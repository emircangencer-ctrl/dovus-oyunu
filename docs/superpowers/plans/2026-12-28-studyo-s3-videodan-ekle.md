# Stüdyo S3 — Videodan hareket ekleme — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (yerinde/native; Emir istemedikçe alt ajan yok). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emir yeşil fonlu Canva videosunu Stüdyo'ya sürükler, bulunan çekimleri hareketlere verir, temizlenmiş kareleri görür ve tek tuşla karaktere ekler; Dene'de dövüşür. Pehlivan ekran kartında 128 MB sınırının altına iner.

**Architecture:** Bir Web Worker videoyu WebCodecs ile kare kare çözer (mediabunny), WebGL2 ile yeşil fonu ayıklar, işlemcide yalnız bağlantı/delik işlerini yapar, kareleri bitirir ve hareket başına WebP sayfası üretir. Ana sayfa yalnız arayüzdür; sayfalar IndexedDB'ye, paket değişikliği oturuma (tek geçmiş adımı) yazılır. Doku sıkıştırma çizicide, yüklemede ve ekran kartında yapılır.

**Tech Stack:** TypeScript, WebGL2, WebCodecs, mediabunny 1.66.8 (MPL-2.0, yalnız `/studyo` parçasında), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-karakter-studyosu-design.md` (4.4, 4.7, 5/S3, 7). Onaylı ekran: 22 (`docs/tasarim/ekranlar/StudyoVideo.dc.html`). Kaynak hat: `tools/sprite-hatti/video/{key,extract2,build_sprites}.py`.

## Global Constraints

- Oyun ana parçası büyümez: mediabunny ve video kodu yalnız `/studyo` altında, ayrı yüklenir.
- Simülasyon değişmez; paketteki tüm `fighter` sayıları tam sayı.
- Eski `pack.json` (v1) değişmeden yüklenir; yeni alanlar isteğe bağlı.
- Duruş boyu 480 sprite pikseli (`scale` 0.5); dış hat varsayılan 2 px, rengi (0.11, 0.05, 0.07).
- Kare üst sınırı: bekle 24, döngüler 32, özel 24, diğerleri 16.
- Sayfa en çok 4096×4096. Bütçe 128 MB (sıkıştırılmış).
- Bağımlılık sürümü tam sabit. Türkçe arayüz, Biome ve `pnpm typecheck` temiz.

## Review Focus

1. Sağdaki yarı saydam ikinci figür (gerçek v2b videosu) hiçbir karede görünmez; dövüşçünün oraya uzanan kolu kesilmez.
2. Sola bakan karakterli video: YÖN ile çevrilince vuruş kutusu öne düşer.
3. Yeşil fonu olmayan, bozuk ya da çözülemeyen dosya: ekran nedenini söyler, öteki videolar işlenmeye devam eder.
4. Ekleme sırasında sayfa kapanır ya da depolama dolarsa: taslak eski hâliyle açılır, eksik sayfalı paket oluşmaz.
5. Ekleyip Ctrl+Z, yine Ctrl+Shift+Z: düzenleyici ve Dene doğru sayfaları çizer; yenileyince de.

---

### Task 1: Ekran kartında doku sıkıştırma

**Files:** Create `packages/render/src/bc.ts`, `packages/render/src/bc-coz.ts` (yalnız sınama: BC7 kip 6 / BC4 çözücü), `bc-coz.test.ts`; Modify `gl.ts`, `canvas.ts`, `types.ts`, `index.ts`; `apps/game/src/karakter/{paket,yukle}.ts`, testleri, `apps/game/src/gorunum/olcum.ts`; Test `e2e/karakter.spec.ts`

**Interfaces — Produces:**
```ts
// SpriteRenderer
readonly compressed: boolean;                       // BC7 + BC4 var mı
compress(src: TexImageSource, opts?: { red?: boolean }): Promise<Tex>;  // yoksa texture() ile aynı sonuç
// paket.ts
function textureBytes(art: PackArt): number;        // Σ px × 1.125 (maske yoksa × 1)
```
`Tex.w/h` 8'in katına yuvarlanmış boyuttur, kare koordinatları değişmez. Kodlama 512 satırlık dilimlerle, dilimler arasında `fenceSync` beklenir; her dilim çizicinin durumunu geri kurar.

- [ ] Failing tests: `bc-coz.test`: elle kurulmuş bloklar doğru çözülür. `paket.test`: `textureBytes` = 1.125 × piksel. `pehlivan.test`: bütçenin altında, uyarı yok. `e2e`: `__dokuSinav()` Pehlivan sayfa 0 için PSNR ≥ 40 dB, opak piksellerin alfası 255; `__perf` çizim çağrısı değişmez.
- [ ] FAIL → uygula (kip 6: 4B ana eksen, p-bit seçimi, 2 en küçük kareler turu; opak blokta p=1) → PASS → görüntüyü yan yana gözle karşılaştır.
- [ ] Commit `perf(render): dokular yüklenirken ekran kartında sıkıştırılır (BC7/BC4)`

### Task 2: Paket sayfaları ve taslak sayfa deposu

**Files:** Modify `karakter/{paket,yukle}.ts`, `studyo/{taslak,oturum,kirp,karakterler,duzenleyici,dene,index}.ts`; Create `studyo/sayfalar.ts`, `studyo/zip.ts`, testleri

**Interfaces — Produces:**
```ts
// PackArt'a: files?: [color: string, mask: string | null][]  (yoksa sayfa_N.webp / maske_N.webp); bodyH?: number
function pageFiles(art: PackArt, i: number): [string, string | null];
function pruneArt(art: PackArt): PackArt;           // kullanılmayan kare ve sayfaları atar, sıraları düzeltir; değişmezse aynı nesne
// yukle.ts
type PageSource = (file: string) => string;          // dosya adı → adres
function createArtCache(r: SpriteRenderer, src: PageSource): { get(p: CharPack): Promise<CharArt>; peek(p: CharPack): CharArt | null; release(): void };
// sayfalar.ts (IndexedDB `sysko-studyo-sayfa`, anahtar `<id>/<dosya>`)
interface PageStore { put(id: string, files: Map<string, Blob>): Promise<void>; list(id: string): Promise<Map<string, Blob>>; keepOnly(id: string, files: Set<string>): Promise<void> }
// Session'a: pageUrl(file): string; addPages(files: Map<string, Blob>): Promise<void>
// zip.ts: function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array   // sıkıştırmasız
```
Kural: `addPages` bitmeden `commit` yok. Açılışta taslağın kullanmadığı sayfalar silinir. Taslak sayfası eksikse taslak yok sayılır, uyarı verilir. Dışa aktarma: taslak sayfası varsa `<id>.zip` (pack.json + sayfalar), yoksa bugünkü `pack.json`.

- [ ] Failing tests: `checkPack` files uzunluğu ve ad biçimi; `pruneArt` sıraları; oturum: sayfa eklenip yeniden açılınca adresi var, eksik sayfada yerleşik pakete döner; zip Node'da `unzip -t` ile açılır.
- [ ] FAIL → uygula → PASS (tüm eski Stüdyo e2e'leri değişmeden) → Commit `feat(studyo): taslak kendi çizim sayfalarını taşır`

### Task 3: Yeşil fonu ayıklama

**Files:** Create `studyo/video/bolge.ts` (+test), `anahtar.ts`, `kes.ts` (+test), `tools/video-ornek/uret.py` (deneme videosu ve gerçek alfa), `e2e/ornek/*.mp4`

**Interfaces — Produces:**
```ts
// bolge.ts — Uint8Array maske, genişlik, yükseklik
labels(m, w, h): { lab: Int32Array; n: number; area: Int32Array; box: Int32Array; cx: Float32Array; cy: Float32Array };
dilate(m, w, h, rx, ry), erode(...), open(...), close(...), fillHoles(m, w, h), blur3(a, w, h)
// anahtar.ts
class Keyer { constructor(w: number, h: number); raw(f: TexImageSource, ghost: Ghost | null): RawKey; dispose(): void }
type RawKey = { w: number; h: number; alpha: Uint8Array; skin: Uint8Array; teal: Uint8Array };
// kes.ts — extract2.py'nin karşılığı
type Cut = { x: number; y: number; w: number; h: number; alpha: Uint8Array; hip: number; cy: number };
cut(raw: RawKey, floorY: number, near: number | null): Cut | null;
findGhost(plate, tracks): Ghost | null;
```
Değerler extract2.py'den: greenness eşikleri 0.05–0.18, fark 0.09–0.20, renk farkı ×3 0.10–0.22, maske eşiği 0.28, bulanıklık σ 45/180 piksel.

- [ ] Failing tests: bölge işlemleri küçük elle yazılmış maskelerde; `cut` sentetik ham maskede doğru kutu, delik kapalı, uzak leke yok.
- [ ] Deneme videosu: Pehlivan'ın kareleri + yeşil fon, zemin, yer gölgesi, hayalet; gerçek alfa bilinir. Tarayıcıda alfa hatası ortalama ≤ 2/255, kenar dışında kaçak piksel yok; aynı girdide Python hattından kötü değil.
- [ ] Commit `feat(studyo): yeşil fon ekran kartında ayıklanır`

### Task 4: Videoyu okuma ve çekim bulma

**Files:** Create `studyo/video/oku.ts`, `cekim.ts` (+test)

**Interfaces — Produces:**
```ts
openVideo(file: Blob): Promise<{ w: number; h: number; count: number; fps: number; frames(from: number, to: number): AsyncGenerator<{ i: number; frame: VideoFrame }>; close(): void }>;
type Pose = { box: [number, number, number, number]; hip: number; cy: number; reach: number; sil: Uint8Array /* 84×48, kalçaya hizalı */ } | null;
type Shot = { from: number; to: number; kind: 'dur' | 'ileri' | 'geri' | 'hareket' };
findShots(poses: Pose[], fps: number): Shot[];
```
- [ ] Failing tests (sentetik pozlar): duruş–yumruk–duruş–tekme → iki `hareket`; sıçrayan konum → kesme; kayan kalça → `ileri`/`geri`; 1 sn üstü duruş → `dur`; hiç hareket yok → tek `dur`; boş video → [].
- [ ] FAIL → uygula → PASS → Commit `feat(studyo): videodaki çekimler bulunur`

### Task 5: Zamanlama

**Files:** Create `studyo/video/zaman.ts` (+test)

**Interfaces — Produces:**
```ts
spread(frames: number[], total: number, max: number): { f: number[]; t: number[] };
suggestActive(poses: Pose[], shot: Shot): number;    // ucun en uzağa vardığı ilk kare
findLoop(poses: Pose[], from: number, to: number, min: number, max: number): [number, number] | null;
planMove(p: CharPack, ref: MoveRef, poses: Pose[], shot: Shot, active: number | null, fps: number): MovePlan;
type MovePlan = { frames: number[]; ticks: number[]; active: number | null; loop: number | null; anchor: 'sabit' | 'kalca' | 'hava' };
```
Saldırı: başlangıç = mermide `spawn`, değilse `startup`; vuruş karesi `active` boyunca durur; kalan toparlanmaya. `kalca`: yürüme, koşu, geri sıçrama, `move`'u olan saldırı. `hava`: zıplama yuvaları, havada darbe, hava saldırıları.

- [ ] Failing tests: Pehlivan Hafif Yumruk → süre toplamı 14, vuruş adımı 3 kare; kare sayısı sınırı aşılmaz; sentetik periyodik pozda döngü doğru periyodu bulur; yürüyüş turu dövüşçünün hızına denk süre alır.
- [ ] Commit `feat(studyo): video kareleri oyunun zamanlamasına oturur`

### Task 6: Kareyi bitirme

**Files:** Create `studyo/video/bitir.ts` (GPU: küçültme, renk, dış hat), `kispet.ts` (+test)

**Interfaces — Produces:** `finish(cut, color, scale, outline): { w; h; rgba: Uint8Array; mask: Uint8Array | null; ox; oy }` — `build_sprites.py clean()` ve `pants_mask()` karşılığı (6 basamak cel %45, doygunluk ×1.08, karşıtlık ×1.07, taban gölgesi ve adacık temizliği). `mask` null: koyu bölge gövdenin %4'ünden küçük.

- [ ] Failing tests: `kispet` küçük sentetik gövdede yalnız koyu bölgeyi, saçı değil. Tarayıcıda: deneme videosunun karesi Python çıktısıyla PSNR ≥ 30 dB.
- [ ] Commit `feat(studyo): kareler dış hat ve kıspet maskesiyle bitirilir`

### Task 7: Pakete ekleme

**Files:** Create `studyo/video/yerlestir.ts` (+test), `studyo/video/ekle.ts` (+test)

**Interfaces — Produces:**
```ts
shelf(sizes: [number, number][], max?: number): { pages: [number, number][]; at: { p: number; x: number; y: number }[] };
type NewMove = { ref: MoveRef; frames: PackFrame[]; steps: PackStep[]; loop: number | null; active: number | null; tip: [number, number] | null; body: Box | null; pages: { files: [string, string | null]; size: [number, number] }[] };
applyMoves(p: CharPack, moves: NewMove[]): CharPack;  // checkPack'ten geçer; tek nesne
```
- [ ] Failing tests: yerleşimde çakışma yok, sınır aşılmaz; ekle: yer tutucu hazır olur, eski canlandırmanın yalnız ona ait kareleri gider, paylaşılan canlandırma (koşu) bozulmaz, vuruş kutusunun ön kenarı uçta, ayarlı vurulma kutusu değişmez, `checkPack` hatasız.
- [ ] Commit `feat(studyo): videodan gelen hareket pakete girer`

### Task 8: İşçi

**Files:** Create `studyo/video/isci.ts`, `is.ts` (ana taraf), `ileti.ts` (türler)

**Interfaces — Produces:** `createVideoJob(): { open(file: File, onProgress): Promise<VideoInfo>; process(req: ShotRequest, onProgress): Promise<Preview>; build(reqs: ShotRequest[]): Promise<{ moves: NewMove[]; files: Map<string, Blob> }>; cancel(): void; stop(): void }`. Değişmeyen çekim yeniden işlenmez.

- [ ] e2e'de sınanır (Task 9). Commit Task 9 ile.

### Task 9: Videodan ekle ekranı (tasarım 22)

**Files:** Create `studyo/videodan.ts`; Modify `sahne.ts` (sekme, `nav.videodan(id, files?)`, `nav.duzenle(id, ref?)`), `index.ts`, `studyo.css`; Test `e2e/video.spec.ts`

- [ ] Failing e2e: örnek video seçilir → çekimler görünür → biri Hafif Tekme'ye verilir → SONRA görünür → HAREKETLERE EKLE (1) → düzenleyicide Hafif Tekme "Hazır", yenileyince kalır, Ctrl+Z / Ctrl+Shift+Z; Dene'de çizilir. Bozuk dosya ve yeşil olmayan video uyarır. Sola bakan video YÖN ile çevrilir. Klavye: ← → çekim, Enter hareket seç, Esc geri.
- [ ] Uygula → PASS → 1920×1080 ekran görüntüsünü tasarımla karşılaştır → Commit `feat(studyo): Videodan ekle ekranı`

### Task 10: Yeni karakter

**Files:** Create `karakter/sablon.ts` (+test; ölçekleme `tools/paket/pehlivan.ts`'ten taşınır, üretilen `pack.json` bayt bayt aynı kalır); Modify `karakterler.ts`, `oturum.ts`, `taslak.ts`, `duzenleyici.ts`

- [ ] Failing tests: `newPack('AYŞE')` → kimlik `ayse`, `checkPack` hatasız, `art: null`; taslak listesi; e2e: ad yazılır, video seçilir, Bekle verilmeden ekleme kapalı ve nedeni yazılı, eklenince kartı çıkar, Dene açılır, KARAKTERİ SİL (iki tık) kartı kaldırır.
- [ ] Commit `feat(studyo): videodan yeni karakter`

### Task 11: Gerçek videolar, inceleme, teslim

- [ ] Emir'in 4 Canva videosu ekrandan geçer; 11 hareket bugünkü çizimlerle yan yana karşılaştırılır (kare kare ve Dene'de). Kötü olan düzeltilir.
- [ ] Hız: işleme süresi, bellek; dövüş ölçümü (`olcum-chromium`) gerilemez.
- [ ] Kendi incelemen (tüm fark), lint, typecheck, test, build, e2e; `CLAUDE.md`, `docs/DEVIR.md`, `tools/sprite-hatti/video/BENIOKU.md`, `docs/tasarim/BENIOKU.md` güncellenir.
- [ ] Push `gorsel-kanit` → CI yeşil → duman testi → Emir'e adım adım liste, verilen kararlar, ertelenenler.
