# Stüdyo S2a — Kabuk, giriş kilidi ve hareket düzenleyici — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emir `/studyo` adresinde yönetici anahtarıyla Stüdyo'ya girer, pehlivanın hareketlerini (kare verisi, kutular, kare süreleri) görerek düzenler; taslak tarayıcıda saklanır, kombolar arka planda sınanır, paket dosya olarak dışa aktarılır.

**Architecture:** Stüdyo oyunun ayrı, tembel yüklenen sayfası (`apps/game/src/studyo/`); oyun paketi büyümez. Saf düzenleme
modeli (paket → yeni paket, geri al/yinele) ve kombo doğrulayıcı (Web Worker) DOM'dan ayrı. Kare görünümü Stüdyo'nun tek
WebGL2 çizicisiyle, kutu düzenleme DOM katmanında. Giriş: Worker gizli değişkeni `STUDYO_ANAHTARI` ile karşılaştırma.

**Tech Stack:** TypeScript, Hono (Worker), IndexedDB, Web Worker (Vite `?worker`), @dovus/render, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-karakter-studyosu-design.md` (3: yetki, 4.5, 5/S2). Onaylı ekranlar: "SysKO — Ekran Tasarımları" 18 (Karakterler), 19 (Hareket düzenleyici).

## Global Constraints

- Anahtar depoya ve sohbete girmez; e2e için yalnız deneme değeri `e2e-deneme-anahtari` (wrangler `--var`).
- Stüdyo oyunun ana paketine girmez (`import()` ile ayrı yığın); oyun yollarının davranışı değişmez.
- Kare görünümü yalnız oynarken her karede çizer; dururken yalnız değişince (dizüstünde boş yere ekran kartı yakmaz).
- Doğrulayıcı ana iş parçacığında çalışmaz (Web Worker); arayüz sürüklerken takılmaz.
- Sayılar tam sayı ve sınırlı: başlangıç 1–120, aktif 1–60, toparlanma 0–120, hasar 0–1000, sersemletme/blok sersemi 0–120, donma 0–30, itme 0–200, kare süresi 1–60; kutu w,h ≥ 1.
- Kare görünümü ölçeği: sprite pikseli × 0.9 = sahne pikseli; taban pikseli × 1.8; ayak noktası görünümde (450, 470); görünüm 900×500 (sahne 1920×1080 içinde sol 496, üst 272).
- Arayüz Türkçe, Jersey 10; onaylı tasarımın yerleşimi ve renkleri (yeşil vurulma, kırmızı vuruş, mavi başlangıç, kırmızı vuruş, gri toparlanma).
- Yazı/sayı Biome temiz; `pnpm typecheck` temiz.

## Review Focus

1. Sunucuda anahtar tanımlı değil (503) → giriş ekranı "Anahtar sunucuda tanımlı değil" der ve ne yapılacağını yazar; çökmez.
2. Tarayıcıdaki taslak eski/bozuk (biçim değişti) → yerleşik paket açılır, taslak yok sayılır.
3. Yer tutucu hareket (kendi canlandırması yok) seçilir → zaman çizelgesi kapalı, "yer tutucu" uyarısı; kare verisi yine düzenlenir.
4. Tek sürükleme tek geri alma adımıdır; sürükleme sırasında geçmiş kirlenmez.
5. Doğrulayıcıda hata (geçersiz kombo adımı) → o kombo "sınanamadı" olarak düşer, diğerleri sürer.

---

### Task 1: Sunucuda giriş kilidi

**Files:**
- Create: `apps/server/src/studyo.ts`
- Modify: `apps/server/src/app.ts`, `apps/server/src/app.test.ts`, `playwright.config.ts` (`--var STUDYO_ANAHTARI:e2e-deneme-anahtari`)

**Interfaces:**
- Produces: `POST /api/studyo/oturum`, başlık `x-studyo-anahtari`. 204 eşleşir; 401 `{error:'anahtar_yanlis'}`; 503 `{error:'anahtar_tanimsiz'}` (ortamda yoksa); `cache-control: no-store`. Karşılaştırma: iki değerin SHA-256 özeti sabit sürede (XOR birikimi) karşılaştırılır.
  `export type Env = { STUDYO_ANAHTARI?: string }`; `app = new Hono<{ Bindings: Env }>()`.

- [ ] **Step 1: Write the failing tests** (`app.test.ts`, `app.request(path, init, env)`): doğru anahtar → 204; yanlış → 401 + `anahtar_yanlis`; başlık yok → 401; ortamda anahtar yok → 503 + `anahtar_tanimsiz`; GET → 404 JSON (yol yalnız POST); yanıtta `cache-control: no-store`.
- [ ] **Step 2: Run** `pnpm vitest run apps/server` — Expected: FAIL.
- [ ] **Step 3: Implement** `studyoRoutes(app)` in `studyo.ts`, mount in `app.ts`; playwright webServer komutuna `--var`.
- [ ] **Step 4: Run** `pnpm vitest run apps/server` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): Stüdyo giriş kilidi (yönetici anahtarı)`

### Task 2: Düzenleme modeli

**Files:**
- Create: `apps/game/src/studyo/model.ts`, `apps/game/src/studyo/model.test.ts`

**Interfaces:**
- Consumes: `CharPack`, `Slot`, `SLOTS`, `PackAnim` (karakter/paket); `AttackDef`, `Box`, `FighterDef`.
- Produces:
  ```ts
  type MoveRef = { readonly kind: 'slot'; readonly slot: Slot } | { readonly kind: 'attack'; readonly index: number };
  type MoveEntry = { ref: MoveRef; group: string; label: string; status: 'hazir' | 'yer_tutucu' };
  const SLOT_LABELS: Readonly<Record<Slot, string>>;
  function moveList(p: CharPack): MoveEntry[];
  function ownAnim(p: CharPack, ref: MoveRef): string | null;      // kendi canlandırması (yoksa null)
  function drawnAnim(p: CharPack, ref: MoveRef): string | null;    // çizilen: kendisi ya da yer tutucusu (kare.ts kurallarıyla); çizim yoksa null
  function hurtKeyOf(ref: MoveRef, d: FighterDef): 'standHurt' | 'crouchHurt' | 'airHurt';
  type TimingPatch = Partial<Pick<AttackDef, 'startup' | 'active' | 'recovery' | 'damage' | 'hitstun' | 'blockstun' | 'hitstop' | 'push'>>;
  function setAttack(p: CharPack, i: number, patch: TimingPatch): CharPack;
  function setAttackBox(p: CharPack, i: number, box: Box | null): CharPack;
  function setHurtBox(p: CharPack, which: 'standHurt' | 'crouchHurt' | 'airHurt', box: Box): CharPack;
  function setStepDuration(p: CharPack, anim: string, step: number, t: number): CharPack;
  function setActiveStep(p: CharPack, anim: string, step: number | null): CharPack;
  function advantageOf(atk: AttackDef): { hit: number; block: number };  // sersem − (aktif − 1 + toparlanma)
  type History = { readonly current: CharPack; push(p: CharPack): void; undo(): boolean; redo(): boolean;
                   readonly canUndo: boolean; readonly canRedo: boolean };
  function createHistory(p: CharPack, limit?: number): History;  // varsayılan 200
  ```
  Gruplar ve sıra: `DURUŞ VE HAREKET` (bekle … inis yuvaları), `AYAKTA` / `ÇÖMELİK` / `HAVADA` (`normals.st/cr/air`), `ÖZEL` (normallerde olmayan saldırılar, sırayla), `SAVUNMA VE DARBE` (blok … zafer). Etiketler: yuva için `SLOT_LABELS` (Bekle, Yürü ileri, Yürü geri, Koş, Geri sıçra, Çömel, Zıplamaya hazırlan, Zıpla, İleri zıpla, Geri zıpla, İniş, Blok, Çömelik blok, Hafif darbe, Ağır darbe, Çömelik darbe, Havada darbe, Yere düş, Kalk, Yenilgi, Zafer); saldırı için `AttackDef.name`. Değişmeyen düzenleme aynı nesneyi döndürür (`===`). Sınırlar Global Constraints'teki gibi; tam sayıya yuvarlanır.

- [ ] **Step 1: Write the failing tests** (`model.test.ts`, pehlivan paketiyle `fs`):
  - `moveList`: 21 + 15 = 36 girdi; hazır olanlar tam olarak 11 (bekle, yuru_ileri, yuru_geri, kos, darbe, darbe_hafif, darbe_comel + saldırı 0, 2, 3, 12); ilk grup 'DURUŞ VE HAREKET', ilk etiket 'Bekle'; `{kind:'attack', index:2}` etiketi `fighter.attacks[2].name`.
  - `setAttack(p, 2, {startup: 8})` → yeni nesne, `fighter.attacks[2].startup === 8`, eski paket değişmedi; `{startup: 0}` → 1; `{startup: 7.6}` → 8; `{startup: 7}` (aynı) → `=== p`.
  - `setAttackBox` / `setHurtBox` yuvarlar, `w: 0` → 1; `setStepDuration(p,'agir_yumruk',0,0)` → 1; `setActiveStep(p,'agir_yumruk',2)` → `active === 2`.
  - `advantageOf({hitstun:20, blockstun:15, active:4, recovery:18})` → `{hit:-1, block:-6}`.
  - `drawnAnim`: kos → 'atil'; comel → 'bekle'; saldırı 1 (Hafif Tekme) → 'hafif_yumruk'; kukla paketi → null.
  - `hurtKeyOf`: comel → crouchHurt, zipla → airHurt, `normals.cr[0]` → crouchHurt, `normals.air[0]` → airHurt, bekle → standHurt.
  - `createHistory`: push×2 → undo → current 2. adım; redo → 3.; undo sonrası push → redo yok; limit 2 → en eskisi düşer.
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/studyo/model.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `model.ts`.
- [ ] **Step 4: Run** aynı — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studyo): düzenleme modeli, hareket listesi, geri al`

### Task 3: Taslak deposu ve dosya

**Files:**
- Create: `apps/game/src/studyo/taslak.ts`, `apps/game/src/studyo/taslak.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface DraftStore { load(id: string): Promise<CharPack | null>; save(p: CharPack): Promise<void>; remove(id: string): Promise<void> }
  function memoryStore(): DraftStore;
  function idbStore(dbName?: string): DraftStore;   // 'sysko-studyo', nesne deposu 'taslak', anahtar id
  function exportPack(p: CharPack): string;          // JSON + '\n'
  function importPack(text: string): CharPack;       // checkPack hatalarını birleştirip fırlatır
  ```
  `load` sakladığı paketi `checkPack` ile yeniden denetler; geçersizse `null` döner ve konsola uyarır.

- [ ] **Step 1: Write the failing tests:** memoryStore save→load aynı içerik (kopya, aynı nesne değil); remove → null; geçersiz paket saklanmışsa load → null; `importPack(exportPack(p))` eşit; `importPack('{')` ve geçersiz paket anlamlı Türkçe hatayla fırlatır.
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/studyo/taslak.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** (idbStore yalnız tarayıcıda; e2e'de sınanır).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studyo): taslak deposu (IndexedDB) ve paket dosyası`

### Task 4: Kombo doğrulayıcı (Web Worker)

**Files:**
- Create: `apps/game/src/studyo/dogrula.ts`, `apps/game/src/studyo/dogrula.worker.ts`, `apps/game/src/studyo/dogrula.test.ts`

**Interfaces:**
- Consumes: `registerFighter`, `proveCombo` (@dovus/fight).
- Produces:
  ```ts
  type Verdict = { name: string; ok: boolean; hits: number; expected: number; escapes: string[]; error?: string };
  function judge(p: CharPack): Verdict[];          // eşzamanlı, saf değil (kadroya yazar); işçi bunu çağırır
  function createValidator(): { run(p: CharPack): Promise<Verdict[]>; stop(): void };  // son istek kazanır
  ```
  `judge` her komboyu ayrı dener; fırlatan kombo `{ok:false, error: ileti}` olur.

- [ ] **Step 1: Write the failing tests:** pehlivan paketinde `judge` → 3 kombo, hepsi `ok`; kombonun bir adımı geçersiz saldırıya işaret ederse o kombo `ok:false` ve `error` dolu, diğerleri `ok`; hasar adımını kombo bozacak kadar değiştiren bir düzenleme (`setAttack(p, 0, {hitstun: 1})`) en az bir kombo `ok:false`.
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/studyo/dogrula.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** işçi: `{seq, pack}` alır, `{seq, verdicts}` döner; istemci yalnız en son `seq`'i çözer.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studyo): kombo doğrulayıcı arka planda`

### Task 5: Stüdyo kabuğu, giriş ve Karakterler ekranı

**Files:**
- Create: `apps/game/src/studyo/index.ts`, `giris.ts`, `karakterler.ts`, `studyo.css`, `giris.test.ts`
- Modify: `apps/game/src/main.ts` (`/studyo` → `import('./studyo/index')`)
- Test: `e2e/studyo.spec.ts` (giriş ve kartlar)

**Interfaces:**
- Consumes: Task 1 uç noktası; `fetchPack`, `BUILTIN` (karakter); `DraftStore`, `idbStore`; `moveList`; `textureBytes`.
- Produces:
  ```ts
  // giris.ts
  const KEY_STORAGE = 'studyo:anahtar';
  type GateResult = 'ok' | 'yanlis' | 'tanimsiz' | 'ag';
  function verifyKey(key: string, f?: typeof fetch): Promise<GateResult>;
  function gateMessage(r: GateResult): string;   // ok → ''
  function createGate(onPass: () => void): { stage: HTMLElement; stop(): void };
  // index.ts
  function startStudio(canvas: HTMLCanvasElement, ui: HTMLElement): void;
  type StudioScreen = { stage: HTMLElement; stop(): void };
  type StudioNav = { karakterler(): void; duzenle(id: string): void };
  ```
  Kayıtlı anahtar doğrulanırsa form gösterilmeden geçilir. İletiler: yanlis → "Anahtar yanlış."; tanimsiz →
  "Anahtar sunucuda tanımlı değil. Cloudflare'da STUDYO_ANAHTARI gizli değişkenini ekle."; ag → "Sunucuya ulaşılamadı.
  Bağlantını denetle." Karakterler: tasarım 18; DENE, KOPYALA → YENİ, VİDEO SEÇ düğmeleri "YAKINDA" etiketiyle kapalı;
  taslağı olan kartta "TASLAK" çipi; `#oyun` tuvali Stüdyo'da gizlenir.

- [ ] **Step 1: Write the failing tests**
  - `giris.test.ts`: `verifyKey` sahte fetch ile 204→ok, 401→yanlis, 503→tanimsiz, fırlatan fetch→ag; `gateMessage` dört durum.
  - `e2e/studyo.spec.ts`: a) `/studyo` → anahtar alanı; `yanlis` → "Anahtar yanlış."; `e2e-deneme-anahtari` → PEHLİVAN ve KUKLA kartları; sayfa yenilenince form gösterilmeden kartlar. b) Pehlivan kartında "11 / 36".
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/studyo/giris.test.ts` ve `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm -s e2e --project=chromium e2e/studyo.spec.ts` (önce `pnpm -s build`) — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** aynı — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studyo): Stüdyo sayfası, yönetici girişi, karakter kartları`

### Task 6: Hareket düzenleyici

**Files:**
- Create: `apps/game/src/studyo/duzenleyici.ts` (ekran), `kare-gorunum.ts` (WebGL kare görünümü), `kutular.ts` (DOM kutu düzenleme)
- Modify: `apps/game/src/studyo/index.ts`, `studyo.css`, `e2e/studyo.spec.ts`

**Interfaces:**
- Consumes: Task 2–5; `stepAt`, `stepAttack` (karakter/kare); `loadArt`, `CharArt`; `createRenderer`.
- Produces:
  ```ts
  // kare-gorunum.ts — görünüme gömülü kendi tuvali; tampon = 900×500 × sahne ölçeği × dpr
  function createFrameView(host: HTMLElement): {
    setArt(art: CharArt | null): void;
    draw(anim: PackAnim | null, step: number): void;   // dama zemin, zemin çizgisi, ayak işareti, sprite
    resize(stageScale: number): void; release(): void; readonly kind: string };
  // kutular.ts — taban pikseli kutuları görünüm üstünde; sürükle (taşı) ve köşeden boyutla
  function createBoxLayer(host: HTMLElement, onCommit: (role: 'hurt' | 'hit', box: Box) => void): {
    show(hurt: Box | null, hit: Box | null, editable: 'hurt' | 'hit'): void; setScale(stageScale: number): void };
  // duzenleyici.ts
  function createEditor(id: string, nav: StudioNav, store: DraftStore): StudioScreen;
  ```
  Davranış: sol liste (`moveList`, durum noktası), seçili hareketin kendi canlandırması (yoksa yer tutucu uyarısı ve kapalı
  zaman çizelgesi, çizim `pickFrame` mantığındaki yer tutucuyla); zaman çizelgesi küçük resimleri sayfa görüntüsünden CSS
  kırpmayla; evre renkleri saldırıda başlangıç/vuruş/toparlanma; seçili karenin süresi ve "VURUŞ KARESİ YAP"; sağ panel
  saldırıda sekiz ‹ › sayaç + Blok/İptal + Avantaj, yuvada canlandırma bilgisi; oynat/dur, kare ileri-geri, döngü, 1×/¼;
  kutu modu VURULMA/VURUŞ; Boşluk, ←/→, Ctrl+Z, Ctrl+Shift+Z, Esc; her düzenlemede taslağa yazma (400 ms) ve doğrulayıcı
  (300 ms); durum çubuğu: "n / m kombo gerçek" (hepsi değilse kırmızı), doku belleği, "Kaydedildi · SS:DD"; DIŞA AKTAR
  (`pehlivan.pack.json` indirir), TASLAĞI SİL (iki tık). `window.__studyo()` → `{ hareket, adim, oynuyor, cizici, kombolar }`.
  Sürüklemede görünüm geçici paketle güncellenir; geçmişe bırakınca tek adım yazılır.

- [ ] **Step 1: Write the failing tests** (`e2e/studyo.spec.ts`):
  - c) DÜZENLE → listede "Ağır Yumruk"; tıkla → Başlangıç 7; › → 8; "Kaydedildi" görünür; sayfa yenile → yine 8; Ctrl+Z → 7.
  - d) durum çubuğu "3 / 3 kombo gerçek"; Hafif Yumruk'un sersemletmesini 1'e indir → "kombo gerçek" kırmızı (3'ten az).
  - e) Ağır Yumruk vuruş kutusunu 36 sahne pikseli sağa sürükle → DIŞA AKTAR dosyasında `attacks[2].box.x` 20 artmış; Ctrl+Z → kutu eski yerinde.
  - f) "Hafif Tekme" seç → "yer tutucu" uyarısı, zaman çizelgesi kapalı; Başlangıç sayacı çalışır.
  - g) `__studyo().cizici === 'webgl2'`; oynat → `adim` değişir; dur → değişmez.
- [ ] **Step 2: Run** `pnpm -s build && PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm -s e2e --project=chromium e2e/studyo.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** aynı + `pnpm test` + `pnpm lint && pnpm typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(studyo): hareket düzenleyici — kare, kutu, süre ve kare verisi düzenleme`

### Task 7: Yayın ve doğrulama

- [ ] **Step 1:** Tam e2e (`--project=chromium --project=olcum-chromium`), push, CI yeşil, smoke (`expect_version`).
- [ ] **Step 2:** Ekran görüntüsüyle Stüdyo'ya bak (giriş, kartlar, düzenleyici); tasarım 18–19 ile karşılaştır.
- [ ] **Step 3:** Emir'e: Cloudflare'da `STUDYO_ANAHTARI` gizli değişkenini kendisinin ekleme adımları; Stüdyo adresi.
