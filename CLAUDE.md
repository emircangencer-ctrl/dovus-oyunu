# SysKO — Claude Code çalışma talimatı

SysKO, Emir'in tarayıcıda (ileride Windows masaüstünde de) çalışan, MUGEN ruhunda, KOF XIII hissinde 2D dövüş oyunu.
Emir ve yakın çevresi için yapılıyor; çocuklarına bırakmak istediği bir hediye. Gerçek bir stüdyodan çıkmış gibi
görünmeli ve gerçekten oynanmalı. Proje geçmişi, kararlar, şu anki durum ve sıradaki iş: `docs/DEVIR.md` (oturumun
başında oku).

## Emir'le çalışma

- Emir yalnız Türkçe konuşur. Sade, kısa yaz; teknik terimi açıklamadan kullanma.
- Teknik lider sensin. Emir ürün kararlarını verir; teknik kararları sen verirsin. En az soru sor: yalnız gerçekten
  kritik, geri dönüşü zor ya da zevk/ürün kararı olan şeyleri sor.
- Ona gösterilen her plan en sade hâliyle: kim ne yapar, Emir ne alır. Teknik plan ayrıntısı içeride kalır
  (`docs/superpowers/`), Emir'in okuması gerekmez.
- Her teslimde, sohbet mesajının içinde adım adım "şimdi ne yapacağını" yaz (yalnız bir dosyaya bırakma).
- Sabit sıra: derin hata ayıklama → plan (Emir onayı) → kod → derin hata ayıklama → teslim. Yeni bir bölüm başlamadan
  önce kısa planı Emir onaylar; onaydan sonra adım adım izin istemeden yürüt.
- Kısayol yok; sorun kökünden çözülür. Acele yok; en yüksek kalite. Teslimden önce Playwright ile gerçekten dene.
- Kalıcı yön (30 Kasım 2026): cihazın ekran kartına ağırlık ver; her cihazda yüksek performans ve gerçekten akıcı
  oyun; her fırsatta performansı iyileştir; her zaman seçeneklerin en iyisini ara. Hedef ~100 FPS.
- Görsel taban (Emir'in pazarlıksız şartı): en az KOF '97 kalitesi, duruşlar bile canlı animasyon. Karakterler HD
  (düzgün, piksel değil); sahneler canlandırılmış HD piksel art, gerçek Türkiye yerlerinden (Kapadokya, Toros...).
- Tüm sanatsal görseller Canva AI ile üretilir. Her Canva video üretimi için Emir'in ayrı onayı gerekir. Canva görsel
  üretim bağlantılarını Emir'e "[Open generated image](...)" biçiminde ver.
- Arayüz ekranları önce Claude Design tuvalinde tasarlanır ve Emir'e gösterilir, onaydan sonra kodlanır
  (`docs/tasarim/BENIOKU.md`).
- Alt ajan (subagent) kullanma, Emir istemedikçe. Bölüm sonundaki inceleme kendi incelemen.
- Emir'in kısa işaretleri: `Devam` = onay, ilerle · `Boşver` = bu yönü bırak · `Hassas çalış` = derin hata ayıklama ·
  `idare eder` = daha fazla iyileştirme yapma · `Ultrathink` = en yüksek öncelik, en derin düşünme.

## Güvenlik ve sınırlar

- Gizli bilgi (token, anahtar, şifre) depoya ve sohbete girmez. Depoda yalnız test anahtarı `e2e-deneme-anahtari` olur.
- Hesap işlemlerini (Cloudflare gizlileri, GitHub/Canva ayarları, girişler) Emir kendi ekranında yapar; sen adımları yazarsın.
- Ödeme kartı isteyen ürün ya da abonelik yok. Sunucu Cloudflare'in ücretsiz katmanında kalır.
- Emir'in bilgisayarına dosya indirmek ve onun dosyalarını silmek için önce izin al.
- Çocukların fotoğrafları üçüncü taraf yapay zekâ hizmetlerine yüklenmez.
- Bir güvenlik sınıflandırıcısı bir işlemi reddederse etrafından dolaşma; Emir'e söyle.
- Yönetici paneli ve karakter tasarımı (Stüdyo) yalnız Emir'e açık; oyuncu menüsünde görünmez.
- Meshy kaynaklı varlık kullanılırsa CC BY atfı gerekir.
- `main` üretimdir. Çalışma dalı `gorsel-kanit` (önizleme adresine gider). `main`'e birleştirme ya da push yalnız
  Emir'in açık onayıyla. Zorla push (force) yok.

## Depo haritası

- `packages/engine`: genel motor (sabit noktalı matematik, rastgele, girdi, karma, rollback). Oyuna özel şey girmez.
- `packages/fight`: dövüş kuralları (simülasyon, hareket, vuruş kutuları, özel hareket komutları, kombolar, doğrulayıcı,
  kadro: `registerFighter` aynı kimliği yerinde değiştirir).
- `packages/render`: kendi WebGL2 sprite çizicimiz + canvas2d yedek, kalite/ölçüm. `bc.ts`: dokular yüklenirken ekran
  kartında sıkıştırılır (renk BC7, maske yarı boyda BC4).
- `apps/game/src`: `dovus/` dövüş ekranı (`screen.ts`, `FightOptions` ile Stüdyo da kullanır), `karakter/` CharPack
  paketi (biçim, yükleme, çizim, kadro), `studyo/` Karakter Stüdyosu (`/studyo`, ayrı yüklenen parça; `studyo/video/`: videodan hareket, işçide
  `oku → anahtar → kes → bitir`, `cekim`, `zaman`, `ekle`; hattın girişi `hat.ts`), `menu/`,
  `screens/`, `gorunum/` (ekran/çizici kurulumu), `sahne/` (Kapadokya sahnesi), `ui/` (`kit.css` üretilir, elle
  değiştirilmez; renkler `tokens.json`), `hiz-testi/`.
- `apps/server`: Cloudflare Worker (Hono). `studyo.ts`: yönetici anahtarı kapısı (`STUDYO_ANAHTARI`, başlık `x-studyo-anahtari`).
- `apps/game/public/karakterler/<id>/`: karakter paketleri (`pack.json` + sayfalar). Pehlivan paketi
  `tools/paket/pehlivan.ts` ile üretilir (`pnpm paket:pehlivan`).
- `tools/sprite-hatti/video/`: Canva videosundan sprite hattı (Python; `BENIOKU.md`). `tools/ui-kit/`, `tools/art/`: arayüz kiti ve görsel hazırlama.
- `tools/video-ornek/`: yeşil fonlu deneme videosu üretir (doğru sonucu bilinen); küçükleri `e2e/ornek/`'te.
- `e2e/`: Playwright testleri. `docs/superpowers/specs|plans`: tasarım dokümanları ve aşama planları.

## Komutlar

Node 22, pnpm 10 (`corepack enable`). Bulut oturumunda kurulum `.claude/settings.json` kancasıyla kendiliğinden yapılır.

| Komut                                                                                        | Ne yapar                                                                                 |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                                             | bağımlılıklar                                                                            |
| `pnpm lint` / `pnpm format`                                                                  | Biome denetimi / biçim düzeltme                                                          |
| `pnpm typecheck; echo "çıkış=$?"`                                                            | tür denetimi. `-s` ile çalıştırma: alt paket hatalarını sessizce yutar, çıkış kodunu oku |
| `pnpm test`                                                                                  | birim testleri (Vitest)                                                                  |
| `pnpm build`                                                                                 | derleme (e2e'den önce şart: e2e `apps/game/dist`'i sunar)                                |
| `PW_CHROMIUM_PATH=$CHROME_PATH pnpm e2e --project=chromium`                                  | uçtan uca testler (bulutta; Firefox yalnız CI'da)                                        |
| `PW_CHROMIUM_PATH=$CHROME_PATH pnpm e2e --project=chromium --project=olcum-chromium`         | e2e + hız ölçümü                                                                         |
| `gh workflow run smoke.yml --ref gorsel-kanit -f url=<adres> -f expect_version=<7 karakter>` | yayındaki adresi denetler                                                                |

Uzun komut çıktısını dosyaya yönlendirip sonunu oku. Bağımlılık sürümleri tam sabittir (`^`/`~` yok), kilit dosyası
commit edilir. Arayüz metinleri Türkçedir; büyük harf için CSS `text-transform: uppercase` kullanılmaz.

## Yayın akışı

Push → GitHub Actions (`ci.yml`): lint, typecheck, test, build, Chromium + Firefox e2e. Cloudflare Workers Builds depoya
bağlı: `main` → üretim, diğer dallar → önizleme. Önizleme: https://gorsel-kanit-dovus-oyunu.poverapizzeria.workers.dev
(oyun), `/studyo` (Stüdyo), `/gorsel-kanit`. Her ekranın sol altındaki `Sürüm: <kod> (<dal>)` açık olan commit'i gösterir.
Teslim = CI yeşil + duman testi beklenen sürümle yeşil + Emir'e adım adım deneme listesi.

## Öğrenilmiş dersler (tekrarlama)

- CI'daki Firefox'ta WebGL2 yok: canvas2d yedeğine düşer; testler bunu kabul eder.
- Dövüş döngüsünde yakalanmayan bir hata oyunu sessizce durdurur. Stüdyo e2e'sinde sayfa hatası bekçisi var; yeni
  e2e dosyalarında da kullan.
- `__perf.uploads` birikimli sayaçtır; testlerde farkı karşılaştır.
- Önizleme Worker'ları üretim gizlilerini devralmaz; önizleme gizlisini Emir ayrıca kurar.
- Fareyle tıklanan bir menüde üstüne gelince düğmeleri yeniden kurma (tıklama kaybolur); yerinde güncelle.
- IndexedDB yazması sayfa kapanırken beklenmez: Stüdyo taslağı `pagehide`'da localStorage günlüğüne eşzamanlı yazılır.
- Katılma tuşu ya da menü onayı dövüşe saldırı olarak sızmasın (`enterFight` basılı tuşları susturur).
- Video hattını yalnız deneme videosuyla değil gerçek Canva videolarıyla da sına: karanlık fon, ışıklı zemin ve kolunu
  oynatan yarı saydam ikinci figür ancak orada görüldü. Fon kuralını değiştirince kıspete bak (parlak siyah kumaş yeşili
  yansıtır, kural gevşerse delinir).
- Canva 24 karelik videoyu 30 kareyle dışa aktarır (her beşinci kare kopya); `markRepeats` ayıklar.
- Playwright'ta `page.clock.install()` tek başına gerçek zamanı da akıtır; kareye bağlı testlerde `goto`'dan sonra
  `page.clock.pauseAt(...)` ile durdur, zamanı yalnız `runFor` ilerletsin (yoksa test ara ara düşer).

## Süreç

Büyük iş: `superpowers` becerileri (brainstorming → spec → writing-plans → executing-plans, yerinde/native). Spec'ler
`docs/superpowers/specs/`, planlar `docs/superpowers/plans/`, plan defteri `.superpowers/sdd/<plan>/progress.md`
(git dışı). Her görevde önce başarısız test (TDD), sonra kod. Kararları defterde `Ruling:` satırıyla yaz, bölüm
sonunda Emir'e "verdiğim kararlar" ve "ertelenenler" listesini ver.
