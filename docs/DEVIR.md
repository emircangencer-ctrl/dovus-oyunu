# Devir notu — SysKO (24 Aralık 2026, son güncelleme 28 Aralık 2026)

Bu proje 24 Kasım – 9 Aralık 2026 arasında claude.ai'deki tek bir uzun sohbette yürütüldü ve 24 Aralık'ta Claude
Code'a devredildi. Bu belge o sohbetin hafızasıdır: kararlar, durum, sıradaki iş. Kurallar `CLAUDE.md`'de.

## 1. Emir ve çalışma ortamı

- Bağımsız geliştirici ve ürün yöneticisi; birçok kişisel projeyi aynı anda yürütür. Ürün kararlarını kendisi verir,
  teknik uygulamayı Claude'a bırakır. İşleri Claude'un kendisinin yapmasını tercih eder (anlatmak yerine yapmak).
- Bilgisayarı Windows; ekran kartı AMD Radeon tümleşik (tarayıcıda ANGLE / D3D11), ekran 60 Hz. Performans kararları bu
  makinede doğrulanır. Temmuz 2026'da bu makinede Git kurulu değildi / bozuktu; yerelde çalışacaksan önce bunu kontrol ettir.
- Evde PlayStation uyumlu bir oyun kolu var. Kol testleri Aşama 1'in en sonunda yapılacak (Emir'in isteği).
- Oyunu yalnız kendisi ve yakın çevresi oynayacak; bazı aile üyeleri uzakta yaşıyor, bu yüzden online şart.

## 2. Ürün kararları (tarih sırasıyla)

- Kasım 2026: tarayıcıda MUGEN tarzı dövüş oyunu; önce bilgisayar tarayıcısı. Basit hesap sistemi (en fazla ~50–60
  kişi), sıralama, tek ve çift eleme turnuva. Yerel ve online oynanabilmeli. Karakterleri ileride kendisi (ve
  çocukları) ekleyebilmeli.
- Sıra: motor → online → hesap/sıralama/turnuva → Karakter Stüdyosu → karakterler. Klasik + Modern kontrol. KOF XIII
  görünüş ve hissi. v1.0'da 6 karakter. Windows masaüstü sürümü de olacak (web ile birlikte oynanır). Motor ileride başka
  projelerde kullanılabilecek biçimde ayrı tutulur.
- Oyunun adı SysKO. Logo: Canva seçeneği 3 (KOF/SF2/Tekken esintili arcade), "System Knockout" yazısı yok. Bütün menü ve
  arayüz HD piksel art; Emir'in beğendiği Canva turnuva ağacı görselinin temasını izler.
- Sahneler: birkaç arena, hepsi gerçek Türkiye yerlerinden esinli HD piksel art manzaralar (Toros Dağları, Kapadokya...),
  Canva AI ile. Bütün sanatsal ihtiyaçlar Canva AI ile karşılanır.
- 28 Kasım: kombo yaklaşımı onaylandı: KOF tarzı zincirler, özel harekete iptal, karakter başına 2–3 imza kombo. İlk
  vuruşlar oturunca devamı bloklanamaz, kaçılamaz. Her karakterin kendi kombo, özel hareket ve vuruş kutusu sınırları
  olur. Karakter tasarımı ve güç/denge değerleri yalnız Emir'e açık bir yönetici panelinden yönetilir.
- Görsel taban (pazarlıksız): en az KOF '97 kalitesi, duruşlar bile canlı animasyon.
- 29 Kasım: 2D piksel sprite denemesi reddedildi (düşük kalite, çarpık). Meshy + Mixamo ile 3D'den render edilen dövüşçü
  de reddedildi (gerçekçi olmayan duruşlar, iç içe geçen uzuvlar, akıcı değil). Elle yapılan sahne "NES oyunu gibi"
  bulundu. Karakter boyu: seçenek 3 (en büyük, ekran yüksekliğinin ~%44'ü). Gerçekten iyi olmadan örnek gösterilmesin.
- 30 Kasım: görsel yön onaylandı: Canva AI videosundan HD dövüşçü + canlandırılmış HD piksel art sahne. "Çok yavaş"
  sözü oyun hızı değil, çizim performansıydı; hedef ~100 FPS. Seyirciler dövüşçülerle orantılı (küçük değil).
  Karakter Stüdyosu 1c'den hemen sonra gelir. HD çizim modu piksel moddan önce gelir. Kalıcı kural: ekran kartına
  ağırlık, her cihazda yüksek performans, en az soru, her zaman en iyi seçenek.
- 1 Aralık: Stüdyo S2a ve S2b teslim edildi; Emir "fps düşmüyor, güzel", "şimdilik her şey iyi duruyor" dedi.
- Aralık: proje bitince motoru, kendi dövüş oyununu yapmak isteyenler için ücretsiz bir GitHub deposu olarak yayınlamak
  istiyor. O gün yeni, temiz bir depo açılacak (yalnız motor + Stüdyo + örnek karakter); Emir'in kendi Canva görselleri
  ayrı kalacak (dağıtım izni Canva koşullarından kontrol edilecek); lisansı Emir seçecek (MIT önerildi). Şimdiden kural:
  motoru oyuna özel şeylerden temiz tut, her görselin ve parçanın nereden geldiğini kayıt altında tut.
- 9 Aralık: Emir karakterler için three.js sordu. Cevap: oyunu three.js ile çizmek hayır (kendi çizicimiz daha hafif
  ve özel); gerçek 3D karakter hayır (başka oyun olur, Canva üretemez); 3D'yi yalnız üretim aracı olarak (model →
  hareket → her kare yandan render → bugünkü 2D hat) denemeye değer. Öneri: S3'ün ilk adımı olarak Pehlivan'ın tek bir
  hareketini hem Canva videosuyla hem 3D yoluyla yapıp oyunda yan yana göstermek.
- 28 Aralık: Emir S3'ü başlattı; 3D karşılaştırması S5'in başına bırakıldı (3D çıktı da yeşil fonlu video olarak aynı
  ekrandan geçebilir).

## 3. Teknik kararlar

- Kendi motorumuz, TypeScript, tek depo (pnpm çalışma alanı). Deterministik, sabit noktalı simülasyon (rollback'e
  hazır). İlk spec'te PixiJS yazıyordu; 30 Kasım GPU kararıyla kendi WebGL2 çizicimize geçildi (`packages/render`,
  canvas2d yedekli).
- Taban çözünürlük 960×540; sprite pikseli = sahne pikseli = taban pikseli × 2. Sahne standardı 2400×1080, zemin
  çizgisi 950.
- Sunucu Cloudflare Worker (Hono), ücretsiz katman, ödeme kartı yok. Karakter paketleri ileride KV'de (R2 değil).
  Hesaplar şifresiz davet bağlantısıyla, kurtarma kodu ve isteğe bağlı PIN. Glicko-2 sıralama, 3 aylık sezonlar.
  Windows sürümü Electron, imzasız. Türkçe arayüz, çeviri altyapısı hazır.
- Karakter paketi (CharPack v1) = FighterDef + çizim: ölçek 0.5, sayfalar, maskeler (kıspet rengi), kareler,
  canlandırmalar `{loop, active, activeEnd?, steps {f, t, dx, dy}}`, durum → canlandırma eşlemesi, saldırılar, renkler,
  gölge. Eksik hareket yer tutucuyla (bekle'ye düşer) çizilir; çömelme yer tutucuları kutu boyuna göre basılır.
- Karakter başına doku bütçesi ≤128 MB. KTX2/Basis yerine (28 Aralık) dosya WebP kalır, yüklenirken ekran kartında
  BC7/BC4'e sıkıştırılır (`packages/render/src/bc.ts`): Pehlivan 156 MB → 35 MB, görüntü farkı gözle görülmez (41 dB).
  Uzantı yoksa ya da gölgelendirici derlenemezse ham yüklenir; F3 göstergesinde `doku sıkışık/ham` yazar.
- Paket sayfaları: `art.files` (yoksa `sayfa_N.webp`). Videodan gelen her hareketin kendi sayfası var, adı içeriğinin
  özeti; `pruneArt` kullanılmayanı atar. Taslak sayfaları tarayıcıda ayrı IndexedDB'de (`sysko-studyo-sayfa`).
- Stüdyo: `/studyo`, ayrı yüklenen parça. Kapı: Worker gizlisi `STUDYO_ANAHTARI`, başlık `x-studyo-anahtari`, anahtar
  tarayıcıda saklanır. Taslaklar IndexedDB'de (+ kapanırken localStorage günlüğü). Doğrulayıcı Web Worker'da. Hareket
  düzenleyicisi, Komutlar ve Dene aynı oturumu (`studyo/oturum.ts`) paylaşır: tek geçmiş, Ctrl+Z her yerde.

## 4. Yapılanlar

Planlar `docs/superpowers/plans/`, tasarımlar `docs/superpowers/specs/`.

| Bölüm | İçerik |
| ----- | ------ |
| Aşama 0 | depo, CI, Cloudflare, önizleme adresleri, tasarım sistemi, 16 ekran mockup'ı, ad ve logo |
| Menü teması | HD piksel art menü ve arayüz kiti |
| 1a teknik kanıt | deterministik çekirdek, rollback oturumu, hız testi ve ölçüm paneli |
| 1b dövüş çekirdeği | veriyle tanımlı dövüşçü, vuruş/blok/donma/kombo, raunt ve maç, Versus ve Antrenman, HUD, duraklatma, maç sonu |
| 1c | özel hareket komutları (↓↘→ vb.), mermi, zincirler, imza kombolar, kombo doğrulayıcı |
| GPU görsel taban | kendi WebGL2 çizicimiz, Kapadokya sahnesi (canlı katmanlar, seyirci), HD Pehlivan (görsel kanıt) |
| Stüdyo S1 | CharPack, yükleyici, çizim, kadro; Pehlivan paketi oyunda |
| Stüdyo S2a | `/studyo` kapısı, Karakterler ekranı, hareket düzenleyicisi (GPU kare görünümü, kutu düzenleme, zaman çizelgesi, kare verisi, dışa aktarma) |
| Stüdyo S3 | videodan hareket ekleme (tasarım 22), videodan yeni karakter, doku sıkıştırma, taslak sayfaları, zip dışa aktarma |
| Stüdyo S2b | ortak oturum, Komutlar ve kombolar, Dene (taslak gerçek dövüşte, canlı ayar, ¼ hız, kare kare, kombo kaydı) |

## 5. Şu anki durum

- Çalışma dalı `gorsel-kanit`: S3 bitti (28 Aralık), önizlemede. Emir'in denemesi bekleniyor.
- `main` (üretim) yalnız Aşama 0'ı içeriyor; Emir birleştirmeyi henüz onaylamadı. `asama-1` dalı eski bir alt küme
  (`gorsel-kanit` onu tümüyle içerir).
- Devir sırasında (24 Aralık) `e2e/kombo.spec.ts`'deki ara ara düşme düzeltildi (saat durdurulmadığı için kare
  sayısı değişiyordu); depoya `CLAUDE.md`, bu belge, `docs/tasarim/` ve bulut kurulum kancası eklendi.
- Önizlemenin `STUDYO_ANAHTARI` gizlisini Emir kurdu (yanlış anahtar → 401). Üretimde henüz yok (S4'te kurulacak).

## 6. Sıradaki iş (sırayla; Emir değiştirebilir)

1. **S4 — Yayınlama** (tasarım 23): KV, sürümler, geri alma; oyun yayın kaydından okur; üretim gizlisini Emir kurar.
   S3'te eklenenler o güne dek yalnız Emir'in tarayıcısında taslaktır.
2. **S5 — Pehlivan tam set**: başta 3D karşılaştırması (tek hareket, video ve 3D yan yana). Bugünkü 11 hareketi de eldeki
   4 videodan Stüdyo'da yeniden ekle: yeni hat daha temiz (eskide Ateş Topu ve Gövde darbesinde kıspet yırtık, ayak
   bileğinde gölge artığı var). Eksik hareketlerin Canva videoları (yaklaşık 12 yeni üretim, her biri Emir onaylı) →
   Stüdyo → yayın. Şu an 36 hareketin 11'i hazır.
3. **Aşama 1d**: bilgisayar rakip, Arcade, karakter ve sahne seçimi, VS, Ayarlar (tuş atama), ses, açılış ekranı, güç
   göstergesi ve süper, blok iptali, fırlatma, yuvarlanma, geri itme vuruşu, Modern kontroller. En sonda kol testleri.
   Aşama 1 kapısı: Emir aynı bilgisayarda biriyle oynar, akıcılık ölçülür, 10.000 rastgele maçta sıfır determinizm
   hatası, bütün menüler Playwright'tan geçer.
4. Sonra: Aşama 2 online (WebRTC + rollback, lobi), Aşama 3 hesaplar / sıralama / turnuva / Windows sürümü, Aşama 5
   karakterler (6 karakter), v1.0 sonrası Kolay mod, en sonda motorun açık kaynak yayını.

Açık sorular (zamanı gelince): alan adı mı ücretsiz Cloudflare adresi mi (Aşama 3 başı); uzaktaki akrabaların ülkeleri
(Aşama 2 ağ testleri).

## 7. Ertelenen küçük işler

- Canvas2d yedeğinde 2. oyuncunun rengi boyanmıyor.
- Çizim geç gelirse dövüşün ilk saniyesinde doku yüklemesi takılma yapabilir.
- 4K atlasta mipmap yok.
- Kıspet maskesi koyu alt giysi arar: alt giysisi açık renkli yeni karakterde ikinci oyuncu aynı renkte olur.
- Ayakkabılı karakterde zemin lekesi ayıklanmaz (çıplak ayakta ten rengi ayırıyor).
- Dışa aktarılan zip'i geri yükleyen düğme yok.
- Videodan ekle ekranından çıkınca eklenmemiş çekimler kaybolur (videolar yeniden sürüklenir).
- Hareket düzenleyicisi her açılışta yeni bir WebGL bağlamı açıyor, eskisini açıkça bırakmıyor.
- Stüdyo kapısında deneme sınırı (rate limit) yok.
- Dene yalnız klavyeyle oynanıyor (kol desteği kol testleriyle).
- Komutlar ekranında Del kısayolu yok (iki tıkla SİL var).
- Havada saldırılı kaydın "kaydedilemez" yazısı yalnız birim testte sınanıyor.

## 8. Önemli verilmiş kararlar (S2b)

- Oturumda içerik değişikliği `subscribe`, kayıt tamamlandı ayrı `onSaved` kanalı (kayıt yeniden çizim tetiklemez).
- Kombo kaydı saldırı sırasından yapılır; özel hareket tuşu olarak grubun en düşük tuşu yazılır (aynı saldırı).
  Mesafe, ilk saldırının başladığı andaki mesafedir.
- Dene'de rakip aynı karakter (ikinci renk), doğrulayıcının düzeniyle aynı. STÜDYO'YA DÖN, Dene'nin açıldığı ekrana döner.
- Komutu değişen özel hareketi kullanan kombo kırmızıya döner ve "n. adımın komutu artık hiçbir özel harekete ait
  değil" önerisini gösterir; kombolar kendiliğinden güncellenmez.
- Komutlar ekranında kartlar liste uzunluğu değişince kurulur, değer değişince yerinde güncellenir.

## 8b. Önemli verilmiş kararlar (S3)

- Zamanlamayı video değil oyun belirler: saldırıda kare verisi, yürüyüşte dövüşçünün hızı, zıplamada havada kalma süresi.
- Vuruş kutusu her yeni saldırı çiziminde uçtan önerilir; vurulma kutusu yalnız o duruşun ilk çiziminde.
- Art arda birkaç vuruş içeren çekimden duruşu en çok değiştiren tek vuruş alınır; vuruş karesi elle seçilebilir.
- Yarı saydam ikinci figürün tarafında sıkı renk kuralı: içinden yeşil geçen her şey fondur (figür kolunu oynatıyor,
  sabit plaka yetmiyor).
- Çizimi olan hareketin yerine kendiliğinden çekim konmaz; boş Bekle ve yürüyüşler hazır gelir.
- Sayfalar taslaktan önce kalıcı yazılır; sayfası kaybolan hareket yer tutucuya düşer, taslağın kalanı durur.

## 9. Hesaplar ve varlıklar

- GitHub: `emircangencer-ctrl/dovus-oyunu`.
- Cloudflare: Worker `dovus-oyunu`, hesap alt alanı `poverapizzeria.workers.dev`, Workers Builds depoya bağlı.
- Canva: Pehlivan görseli, hareket videoları, Kapadokya arenası ve seyirci kimlikleri
  `tools/sprite-hatti/video/BENIOKU.md`'de. Kaynak videolar depoda yok (git dışı); Canva'dan yeniden indirilir. Bulut
  oturumunda Canva adreslerine izin verildi (28 Aralık); video dosyası, geçici bir tasarıma konup MP4 dışa aktarılarak
  alınıyor (`DAHfB-msATY`, "SysKO video indirme (geçici kopya)"; silinebilir). Emir,
  Canva dosyalarının bilgisayarında `C:\Users\LENOVO\Downloads` klasörüne indirilmesine izin verdi. Şu ana kadar 6 Canva
  video üretimi kullanıldı.
- Claude Design: ekran tasarımları ve tasarım sistemi bağlantıları `docs/tasarim/BENIOKU.md`'de.
- Meshy ve Mixamo hesapları var (3D yolu reddedildi; Meshy varlığı kullanılırsa CC BY atfı).
