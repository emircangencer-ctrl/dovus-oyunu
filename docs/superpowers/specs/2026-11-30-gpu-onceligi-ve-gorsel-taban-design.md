# GPU önceliği ve görsel taban — tasarım

Tarih: 2026-11-30 · Durum: Emir'in yönergesiyle başlatıldı; teknik kararlar Claude'un (teknik lider).
Üst dokümanlar: `2026-11-24-dovus-oyunu-design.md` (Bölüm 5.1 çizim, Bölüm 11 performans), `2026-11-28-kombo-sistemi-design.md`.

## 1. Amaç ve neden

Emir, 2026-11-30: "bundan sonra cihazın ekran kartına ağırlık verelim. her cihazda yüksek performans oynanmasını
istiyorum. mümkün olduğunca her fırsatta oyunun performansını da arttıralım. gerçekten akıcı bir oyun deneyimi
sunmak istiyorum oynayanlara. bana olabildiğince az şey sor ve en yüksek performansı hedefle her zaman."

Aynı gün onaylananlar: görsel yön (videodan HD dövüşçü + HD piksel sahne), çizim modu HD, Karakter Stüdyosu
1c'den hemen sonra.

Görsel kanıt sayfasında (`/gorsel-kanit`) WebGL2'ye geçince Emir'in bilgisayarında (AMD Radeon tümleşik, Full HD)
bir kare her durumda ~6 ms'ye indi (~170 FPS kapasite); Emir 60 Hz ekranında takılma görmedi. Gerçek oyun hâlâ
Canvas 2D ve 960×540 kutu çizimiyle çalışıyor. Bu iş, gerçek oyunu aynı GPU tabanına taşır ve bundan sonraki
bütün görsel işlerin üzerine kurulacağı zemini kurar.

## 2. Hedefler, hedef olmayanlar, ters hedefler

Hedefler:
- Bütün çizim ekran kartında; her karede tek bir WebGL2 bağlamı, toplu çizim, karede sıfır doku yüklemesi.
- Oyun her cihazda açılır: WebGL2 yoksa aynı arayüzle Canvas 2D yedek çizici (daha sade ama oynanır).
- Yerel çözünürlükte keskin HD çizim; zayıf cihazda kendiliğinden çözünürlük düşürme, güç gelince geri yükseltme.
- Mantık 60 Hz sabit adım (rollback buna dayanır); çizim ekranın tazeleme hızında, ara değerlemeyle.
- Kapadokya sahnesi gerçek dövüşün ilk sahnesi olur.
- Performans gerilemesi otomatik testte yakalanır (çizim çağrısı ve doku yükleme sınırları).

Hedef olmayanlar (bu adımda):
- Pehlivanın gerçek dövüşe girmesi: tam hareket seti (çömelme, zıplama, blok, düşme, tüm normal vuruşlar) ve vuruş
  kutuları Karakter Stüdyosu'nda üretilir. Gerçek dövüşte antrenman kuklası kutu olarak kalır (ana tasarım, karar 7).
- WebGPU arka ucu, sıkıştırılmış dokular (KTX2/Basis), çizimin ayrı iş parçacığına (OffscreenCanvas) taşınması:
  ölçümle gerekçelendiği adımda (Bölüm 6).

Ters hedefler:
- Güçlü bilgisayarda 60 FPS'e takılıp zayıf cihazda oynanamayan oyun.
- Kalite ayarını oyuncuya bırakmak (varsayılan otomatik; ayar yalnızca isteyen için).
- Çizimin oyun mantığını etkilemesi (çizim durumu yalnız okur; determinizm bozulmaz).

## 3. Yaklaşımlar (çizici)

| Yol | Kazanç | Bedel | Karar |
| --- | --- | --- | --- |
| PixiJS v8 (ana tasarımdaki plan) | Olgun, sahne ağacı, filtreler, WebGPU seçeneği | ~250 KB kod, sahne ağacı yükü, gölgelendirici özelleştirmesi dolambaçlı | Seçilmedi |
| Kendi WebGL2 toplu çizicimiz | Ölçüldü: ~6 ms / ~34 çağrı; karede çöp yok; kıspet boyama, piksel modu, efekt atlası doğrudan | Metin, filtre gibi şeyleri kendimiz yazarız | **Seçildi** |
| WebGPU önce | Yeni API | Her cihazda yok; 2D sprite işinde darboğaz doldurma hızı, API değil | Seçilmedi (kapı açık) |

Neden: darboğaz tümleşik ekran kartlarında piksel doldurma; API ek yükü değil. Kendi çizicimiz bunu ölçülmüş
olarak karşılıyor, indirmesi küçük (telefonda hızlı açılış), her şeyi kontrol ediyoruz. Arayüz küçük tutulur ki
ölçüm gerekçelendirirse WebGPU arka ucu eklenebilsin. Ana tasarım Bölüm 5.1'deki "PixiJS v8" bu kararla değişir.

## 4. Tasarım

### 4.1 `@dovus/render` (genel katman; dövüşe özgü kod yok)

- `SpriteRenderer` arayüzü: `begin`, `quad`, `sprite` (döndürme, renk çarpanı, ışık/örtme oranı), `rect`, `image`,
  `texture`, `target`/`bindTarget`, `flush`, `finish`, `stats` (çağrı, dörtgen, doku yükleme sayısı).
- İki arka uç: `GlRenderer` (WebGL2; görsel kanıttaki çizici) ve `CanvasRenderer` (Canvas 2D yedek; kıspet boyama ve
  ara hedef yoksa düz çizer). `createRenderer(canvas)` önce WebGL2'yi dener.
- `GpuTimer`: `EXT_disjoint_timer_query_webgl2` varsa ekran kartı süresini kareyi durdurmadan ölçer; yoksa yok sayılır.
- `QualityController` (saf, birim testli): kare süresi örneklerinden çözünürlük katı seçer (1 → 0,85 → 0,7 → 0,55);
  bütçe aşılınca hızlı düşer, uzun süre bol pay varsa yavaşça yükselir; titreşmez.
- `FrameStats` (saf): son karelerin ortanca ve %99 süresi, FPS.

### 4.2 Çözünürlük ve sığdırma

- Oyun alanı pencereyi dolduran en büyük 16:9 dikdörtgen (artık tam sayı kat şartı yok; HD çizim her ölçekte keskin).
- Tuvalin arka tamponu = görünen boyut × cihaz piksel oranı × kalite katı, en çok 2560×1440. Kalite katı düşünce
  yalnız arka tampon küçülür; tarayıcı birleştirirken büyütür (ek çizim geçişi yok).
- Dünya → ekran: taban 960×540 dünya birimi; çizim ölçeği = arka tampon yüksekliği / 540. Sahne sanatı 1080 satırlık
  uzayda çizilmiştir (ölçek / 2).

### 4.3 Sahne ölçüleri

- Sahne sanatı standardı: 2400×1080, zemin çizgisi 950. Onaylı Kapadokya sahnesi bu ölçüde.
- Bu yüzden simülasyon: `STAGE_W` 1440 → 1200 (1,25 ekran; Emir'in görsel kanıtta oynayıp onayladığı genişlik),
  `FLOOR_Y` 440 → 475. Altın özetler bilerek güncellenir.

### 4.4 Ekranlar

- Uygulama tek çizici açar; menü ve dövüş aynı tuvali kullanır (bir tuvalde iki bağlam türü olmaz).
- Dövüş: sahne katmanları ve canlandırmaları (balonlar, mangal alevleri, kuşlar, seyirci coşkusu ağır vuruşta),
  kutu dövüşçüler (tasarım renkleri), gölgeler, blok kalkanı, HD vuruş kıvılcımları (efekt atlası), Antrenman'da
  vuruş/vurulma kutuları. Konumlar önceki ve şimdiki adım arasında ara değerlenir.
- HUD DOM'da kalır (yazı keskin); can barları yalnız birleştiricide değişen `transform` ile güncellenir.

### 4.5 Ölçüm ve kapılar

- `__perf` kancası: çağrı, dörtgen, doku yükleme, kalite katı, ekran kartı ms, FPS.
- F3: ekranda küçük performans göstergesi (FPS, ms, kalite katı).
- e2e: dövüş sırasında karede ≤ 64 çizim çağrısı, dövüş başladıktan sonra 0 doku yükleme; tuvalde 2D bağlam yok
  (WebGL2 olan tarayıcıda).

## 5. Sürekli performans ilkeleri (bundan sonraki her iş)

1. Oyun döngüsünde karede bellek ayırma yok (dizi, nesne, kapanış üretilmez); doku yalnız yüklemede gönderilir.
2. Yeni görsel önce ekran kartı maliyetiyle düşünülür: tam ekran katman sayısı, saydam üst üste çizim, doku boyutu.
3. Her yeni sahne/karakter için ölçüm: Emir'in bilgisayarında kare ms ve çağrı sayısı raporlanır.
4. Yükleme: görüntüler tarayıcıda iş parçacığı dışında çözülür (`createImageBitmap`), hepsi dövüşten önce hazır.
5. Kalite otomatik; zayıf cihazda önce çözünürlük, sonra süs (parçacık sayısı, seyirci canlandırması) düşer.

## 6. Sonraya bırakılanlar ve tetikleyicileri

- Sıkıştırılmış dokular (KTX2 + Basis UASTC): Karakter Stüdyosu'nda karakter başına doku belleği ~200 MB'ı geçtiği
  için; telefon desteğinde zorunlu.
- Mip haritaları: küçültülmüş dövüşçü çiziminde titreme görülürse (Stüdyo içe aktarma adımı).
- OffscreenCanvas + iş parçacığı: online (Aşama 2) ana iş parçacığına yük bindirirse.
- WebGPU: ölçüm WebGL2'de belirgin darboğaz gösterirse.

## 7. Uygulayıcıya bırakılanlar

Dosya düzeni, yedek çizicinin ayrıntıları, kalite eşiklerinin tam değerleri (ölçümle), performans göstergesinin
görünümü.
