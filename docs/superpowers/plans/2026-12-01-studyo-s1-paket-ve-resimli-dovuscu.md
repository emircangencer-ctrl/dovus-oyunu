# Stüdyo S1 — Karakter paketi ve oyunda resimli dövüşçü — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Oyun dövüşçüleri karakter paketinden okur; pehlivan kendi HD çizimiyle (eksik hareketleri yer tutucuyla) gerçek dövüşte, Antrenman ve Versus'ta oynanır.

**Architecture:** `@dovus/fight` kadrosu çalışma anında kayıt alır (`registerFighter`). Paket biçimi, doğrulaması ve
durum→kare seçimi `apps/game/src/karakter/` altında saf modüller; yükleme ve GPU çizimi aynı klasörde. Kukla kodda
tanımlı, dokusuz paket (kutu çizilir). Pehlivan paketi bir kerelik dönüştürücüyle `pehlivan.json` + KUKLA kare
verisinden üretilir (S2'den sonra paketi Stüdyo düzenler).

**Tech Stack:** TypeScript, Vitest, Playwright, WebGL2 (@dovus/render), tsx (dönüştürücü için, yeni geliştirme bağımlılığı).

**Spec:** `docs/superpowers/specs/2026-12-01-karakter-studyosu-design.md` (Bölüm 4.1–4.3, 4.7, 5/S1).

## Global Constraints

- Simülasyon değişmez: kuklalı altın özetler (determinism/rollback testleri) aynı kalır.
- Çizim yolu karede bellek ayırmaz (tek seçenek nesnesi, yerinde güncellenen seçim nesnesi); karede doku yüklemesi yok.
- Dövüşçü başına çizim: gölge + tek dörtgen (sayfa + maske); sayfa değişimi dışında ek toplu çizim yok.
- Sprite pikseli = sahne pikseli = taban pikseli × 2 (`art.scale = 0.5`). Pehlivan boyu Emir'in seçtiği "Boy 3" (ekranın ~%44'ü).
- Adlar ve yorumlar Türkçe; Biome temiz; `pnpm typecheck` temiz.
- Paket dosyası: `apps/game/public/karakterler/<id>/pack.json`, `sayfa_N.webp`, `maske_N.webp`.
- Yer tutucu: eksik hareket en yakın hazır harekete düşer (Bölüm 4.3 şablonu); çömelik ailesi dikeyde basılır.

## Review Focus

1. Paket yüklenemez/bozuk (404, geçersiz JSON, doğrulama hatası) → oyun kuklayla açılır, çökmez.
2. Dövüş dokular yüklenmeden başlar → dokular gelene dek kutu, gelince resim; ekrandan çıkıp yeniden girince dokular hâlâ yerinde (görünüm `release()` paylaşılan dokuyu bırakmaz).
3. Aynı karakter iki tarafta: 2. oyuncu ikinci renk; sola bakan dövüşçü aynalanır ve ayak noktası kaymaz.
4. Süresi sıfır ya da dolmuş durumlar (`stepFit` toplam ≤ 0, saldırının toparlanmasından sonraki kare, havada inişe dek süren saldırı) → son kare, hata yok.
5. Komboda art arda isabet → darbe canlandırması her isabette baştan başlar (`stateFrame` sıfırlanır).

---

### Task 1: Kadro kaydı (`registerFighter`)

**Files:**
- Modify: `packages/fight/src/kukla.ts` (ROSTER)
- Test: `packages/fight/src/roster.test.ts`

**Interfaces:**
- Produces: `registerFighter(def: FighterDef): number` — aynı `id` varsa yerine koyar ve aynı sırayı döndürür, yoksa sona ekler; `rosterIndex(id: string): number` (-1 yoksa); `ROSTER: readonly FighterDef[]` dışa aynı adla kalır (kuklanın sırası 0).

- [ ] **Step 1: Write the failing test** — `roster.test.ts`:
  - `registerFighter({ ...KUKLA, id: 'deneme' })` → 1; `ROSTER[1].id === 'deneme'`; `rosterIndex('deneme') === 1`.
  - aynı id ile ikinci kayıt (name farklı) → yine 1, `ROSTER.length === 2`, `ROSTER[1].name` yeni ad.
  - `rosterIndex('yok') === -1`; `rosterIndex('kukla') === 0`.
  - `initialState({ seed: 1, chars: [1, 0] })` hata vermez ve `def(s, 0).id === 'deneme'`.
- [ ] **Step 2: Run** `pnpm vitest run packages/fight/src/roster.test.ts` — Expected: FAIL (`registerFighter` yok).
- [ ] **Step 3: Implement** in `kukla.ts`: iç dizi `const roster: FighterDef[] = [KUKLA]`, `export const ROSTER: readonly FighterDef[] = roster`, iki fonksiyon.
- [ ] **Step 4: Run** `pnpm vitest run packages/fight` — Expected: tümü PASS (altın özetler değişmez).
- [ ] **Step 5: Commit** `feat(fight): kadro çalışma anında dövüşçü kaydı alır`

### Task 2: Paket biçimi ve doğrulama

**Files:**
- Create: `apps/game/src/karakter/paket.ts`
- Test: `apps/game/src/karakter/paket.test.ts`

**Interfaces:**
- Consumes: `FighterDef`, `KUKLA`, `ST` (@dovus/fight).
- Produces:
  ```ts
  type PackFrame = { p: number; x: number; y: number; w: number; h: number };
  /** dx, dy: karenin sol üstü, ayak noktasına göre (sprite pikseli, sağa bakarken); t: süre (kare, ≥1) */
  type PackStep = { f: number; t: number; dx: number; dy: number };
  /** loop: döngü başı adım (null = son karede kal); active: vuruş adımı; activeEnd: aktif bitişi (yoksa active+1) */
  type PackAnim = { loop: number | null; active: number | null; activeEnd?: number; steps: PackStep[] };
  type PackColor = { name: string; rgb: [number, number, number] | null };
  type PackArt = { scale: number; pages: number; pageSizes: [number, number][]; masks: boolean; frames: PackFrame[];
    anims: Record<string, PackAnim>; states: Partial<Record<Slot, string>>; attacks: (string | null)[];
    colors: PackColor[]; shadow: number };
  type CharPack = { v: 1; id: string; name: string; version: number; fighter: FighterDef; art: PackArt | null };
  const SLOTS: readonly Slot[]; // bekle yuru_ileri yuru_geri kos geri_sicra comel zipla_hazir zipla zipla_ileri
                                // zipla_geri inis blok blok_comel darbe_hafif darbe darbe_comel darbe_hava yere_dus kalk ko zafer
  const FALLBACK: Readonly<Record<Slot, Slot | null>>; // değerler aşağıda
  const CROUCH_SLOTS: ReadonlySet<Slot>; // comel, blok_comel, darbe_comel
  const KUKLA_PACK: CharPack; // fighter: KUKLA, art: null
  function checkPack(raw: unknown): { pack: CharPack | null; errors: string[]; warnings: string[] };
  function missingSlots(p: CharPack): Slot[]; // art'ı olan pakette states'te karşılığı olmayan yuvalar
  function textureBytes(art: PackArt): number; // Σ w·h·4 (+ maskeler w·h)
  const TEX_BUDGET = 128 * 1024 * 1024;
  ```
  FALLBACK: kos→yuru_ileri, geri_sicra→yuru_geri, comel→bekle, zipla_hazir→comel, zipla→bekle, zipla_ileri→zipla,
  zipla_geri→zipla, inis→zipla_hazir, blok→bekle, blok_comel→comel, darbe_hafif→darbe, darbe→bekle,
  darbe_comel→darbe_hafif, darbe_hava→darbe, yere_dus→darbe, kalk→bekle, ko→yere_dus, zafer→bekle, bekle→null.

- [ ] **Step 1: Write the failing tests** — `paket.test.ts` (küçük geçerli paket yapıcısı test içinde):
  - geçerli paket → `errors` boş, `pack` dolu; `checkPack(KUKLA_PACK).errors` boş.
  - hata durumları, her biri `errors` içinde anlamlı Türkçe ileti ve `pack === null`: `v !== 1`; `fighter.id !== id`;
    tam sayı olmayan sayı (ör. `walkF: 1.5`); `normals.st` saldırı dizisi dışında; `specials[0].attack` dışarıda;
    `targetCombos` adımı dışarıda; kare `p >= pages`; adım `f` kare dizisi dışında; `t < 1`; `loop`/`active` adım dışı;
    `states.bekle` tanımsız (art varken); `states` değeri olmayan anim; `attacks.length !== fighter.attacks.length`.
  - `textureBytes` 2 sayfa (100×50, 10×10) maskeli → `(5000+100)*4 + 5100`; bütçe aşımı `warnings`'e düşer, `errors`'a değil.
  - `missingSlots`: yalnız `bekle` tanımlı pakette `SLOTS.length - 1` yuva.
  - her yuvanın FALLBACK zinciri döngüsüz `bekle`'ye ulaşır.
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/karakter/paket.test.ts` — Expected: FAIL (modül yok).
- [ ] **Step 3: Implement** `paket.ts`; doğrulama elle yazılır (şema kütüphanesi yok), ilk hatada durmaz, tüm hataları toplar.
- [ ] **Step 4: Run** aynı komut — Expected: PASS.
- [ ] **Step 5: Commit** `feat(karakter): paket biçimi, şablon yuvaları ve doğrulama`

### Task 3: Durum → kare seçimi

**Files:**
- Create: `apps/game/src/karakter/kare.ts`
- Test: `apps/game/src/karakter/kare.test.ts`

**Interfaces:**
- Consumes: Task 2 tipleri, `FALLBACK`, `CROUCH_SLOTS`; `Fighter`, `FighterDef`, `AttackDef`, `ST`.
- Produces:
  ```ts
  function stepAt(a: PackAnim, t: number): number;               // sürelerle; loop varsa loop..son arası döner, yoksa son adım
  function stepFit(a: PackAnim, t: number, total: number): number; // tüm canlandırma total kareye orantılı; total ≤ 0 ya da t ≥ total → son adım
  function stepAttack(a: PackAnim, t: number, atk: AttackDef, air: boolean): number;
  type Pick = { anim: PackAnim | null; name: string; step: number; sy: number; placeholder: boolean };
  function newPick(): Pick;
  function pickFrame(p: CharPack, d: FighterDef, f: Fighter, out: Pick): Pick; // art yoksa anim null, name 'kutu'
  const HEAVY_STUN = 18;
  ```
  `stepAttack`: üç evre — [0, başlangıç) → adımlar [0, active); [başlangıç, başlangıç+aktif) → [active, activeEnd);
  sonrası → [activeEnd, son] toparlanmaya orantılı (havada: adımların kendi süresiyle, sonra son adım). Başlangıç =
  `atk.projectile ? atk.projectile.spawn : atk.startup`; aktif = `atk.projectile ? 1 : atk.active`. Evre içi konum,
  adım sürelerinin birikimli payına göre. `active === null` ise tüm canlandırma `stepFit(t, toplam)`.
  Yuva ve örnekleyici: IDLE bekle/stepAt; WALK_F, WALK_B, RUN, CROUCH, AIR (vx·facing >0 zipla_ileri, <0 zipla_geri,
  0 zipla), KO, WIN → stepAt; PREJUMP stepFit(prejump); LANDING, BLOCK_*, HIT_*, KNOCKDOWN, WAKEUP →
  stepFit(stateFrame + stun); BACKDASH stepFit(backdash.frames). HIT_ST: `stateFrame + stun >= HEAVY_STUN` → darbe,
  değilse darbe_hafif. Saldırı: `art.attacks[i]` yoksa yer tutucu — aynı `kind`'daki ilk hazır saldırı canlandırması,
  o da yoksa ilk hazır saldırı, o da yoksa bekle. Yuva çözümü FALLBACK zinciriyle; çömelik yuva (ya da `normals.cr`
  saldırısı) çömelik olmayan bir canlandırmaya düşerse `sy = crouchHurt.h / standHurt.h`, aksi 1.
  `placeholder` = istenen yuva/saldırı kendi canlandırmasıyla gelmediyse true.

- [ ] **Step 1: Write the failing tests** — `kare.test.ts`, el yapımı küçük paketle (adım süreleri [2,2,2]):
  - `stepAt`: t=0→0, 1→0, 2→1, 5→2, 6 (loop 0)→0, 6 (loop null)→2, 9 (loop 1)→1.
  - `stepFit`: total 12 → t=0→0, t=4→1, t=11→2; total 0 → 2; t ≥ total → 2.
  - `stepAttack` (5 adım, active 2, startup 4, active 2, recovery 6): t=0→0, t=3→1, t=4→2, t=5→2, t=6→3, t=11→4, t=40→4.
    Mermili saldırı (spawn 8): t=7→1, t=8→2.
  - `pickFrame`: IDLE → name 'bekle'; HIT_ST stun 19, stateFrame 0 → 'darbe'; stun 10 → 'darbe_hafif' (yoksa 'darbe');
    CROUCH yalnız bekle olan pakette → name 'bekle', `sy` = 100/160 (kukla kutuları), placeholder true;
    AIR vx>0 facing 1 → zipla_ileri zinciri; facing -1 vx>0 → zipla_geri zinciri; saldırı canlandırması yok →
    aynı kind'ın hazır canlandırması, placeholder true; `art: null` → name 'kutu', anim null.
  - `pickFrame` aynı `out` nesnesini döndürür (bellek ayırmaz).
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/karakter/kare.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `kare.ts`.
- [ ] **Step 4: Run** aynı komut — Expected: PASS.
- [ ] **Step 5: Commit** `feat(karakter): durumdan canlandırma karesi seçimi, yer tutucular`

### Task 4: Pehlivan paketi

**Files:**
- Create: `tools/paket/pehlivan.ts` (dönüştürücü), `apps/game/public/karakterler/pehlivan/pack.json` (üretilir)
- Move: `apps/game/public/gorsel-kanit/pehlivan_{0,1,2}.webp` → `apps/game/public/karakterler/pehlivan/sayfa_{0,1,2}.webp`,
  `pehlivan_maske_N.webp` → `maske_N.webp`
- Modify: `apps/game/src/gorsel-kanit/assets.ts` (doku yolları yeni yere), root `package.json` (`tsx` geliştirme bağımlılığı, `"paket:pehlivan": "tsx tools/paket/pehlivan.ts"`)
- Test: `apps/game/src/karakter/pehlivan.test.ts`

**Interfaces:**
- Consumes: `checkPack`, `missingSlots`, `textureBytes` (Task 2); `registerFighter` (Task 1); `proveCombo` (@dovus/fight).
- Produces: geçerli `pack.json` (id `pehlivan`, ad `PEHLİVAN`, sürüm 1).

Dönüştürücü kararları (sayılar sabit noktaya `px()` kuralıyla, 1/256 katı):
- Kare verisi KUKLA'dan; geometri ×1.5 (tüm kutular, `pushHalf`, `push`, mermi `x, y, box`, kombo `range` (yoksa 70 → 105),
  zıplama `vy`, `hopVy`, `gravity`); hızlar ×1.25 (`run`, `jump.vxF/vxB`, `backdash.vx/decel`); `walkF = cycle_dx/süre/2`,
  `walkB = |cycle_dx|/süre/2` (yürüme canlandırmalarından); zamanlamalar aynı.
- Canlandırması olan saldırıların kutusu ucundan: `x = round(tip.x/2) - w`, `y = round(tip.y/2) - round(h/2)` (w, h ölçekli
  kukla kutusu): A.LP←hafif_yumruk, A.HP←agir_yumruk, A.HK←agir_tekme; Ateş Topu mermisi doğuşu ozel ucundan.
- Adımlar: `dx = ox - hx`, `dy = oy`, `t`, `f`; `loop: true → 0`, `false → null`; `active` aynen.
- `states`: bekle, yuru_ileri, yuru_geri, kos←atil (`loop` = adım sayısının yarısı), darbe, darbe_hafif, darbe_comel←darbe_govde.
- `attacks`: LP, HP, HK, ATES dolu; diğerleri null. `colors`: siyah null, kizil [0.78,0.13,0.1], lacivert [0.14,0.26,0.66].
- `scale 0.5`, `shadow 70`, `pageSizes` webp boyutlarından (başlıktan okunur; görüntü kütüphanesi eklenmez).

- [ ] **Step 1: Write the failing test** — `pehlivan.test.ts` (paketi `fs` ile okur):
  - `checkPack` → `errors` boş; `pack.fighter.id === 'pehlivan'`.
  - `missingSlots` hazır yuvaları içermez (bekle, yuru_ileri, yuru_geri, kos, darbe, darbe_hafif, darbe_comel).
  - `textureBytes(art)` > `TEX_BUDGET` ve `warnings` bütçe uyarısını içerir (S3'e kadar beklenen durum).
  - kayıt sonrası her `fighter.combos` girdisi için `proveCombo(spec, [i, i]).ok === true`.
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/karakter/pehlivan.test.ts` — Expected: FAIL (dosya yok).
- [ ] **Step 3: Implement** dönüştürücüyü yaz, `git mv` ile dokuları taşı, `pnpm paket:pehlivan` çalıştır.
- [ ] **Step 4: Run** aynı test — Expected: PASS. Kombo kanıtı düşerse ölçek kararını ölçülü değiştir (önce `range`,
  sonra mermi hızı) ve deftere kural olarak yaz.
- [ ] **Step 5: Run** `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm -s e2e --project=chromium e2e/gorsel-kanit.spec.ts` — Expected: PASS (görsel kanıt yeni yoldan yükler).
- [ ] **Step 6: Commit** `feat(karakter): pehlivan paketi (dönüştürücü, dokular paket klasöründe)`

### Task 5: Oyunda resimli dövüşçü

**Files:**
- Create: `apps/game/src/karakter/yukle.ts`, `apps/game/src/karakter/cizim.ts`, `apps/game/src/karakter/kadro.ts`
- Test: `apps/game/src/karakter/kadro.test.ts`, `e2e/karakter.spec.ts`
- Modify: `apps/game/src/dovus/render.ts`, `apps/game/src/dovus/screen.ts`, `apps/game/src/main.ts`,
  `e2e/kombo.spec.ts`, `e2e/dovus.spec.ts`, `e2e/perf.spec.ts` (kukla davranışına bağlı olanlar `?kadro=kukla` ile açılır)

**Interfaces:**
- Consumes: Task 1–4.
- Produces:
  ```ts
  // yukle.ts
  type CharArt = { pack: CharPack; pages: Tex[]; masks: (Tex | null)[] };
  function fetchPack(base: string): Promise<CharPack>;              // checkPack hatasında fırlatır
  function loadArt(r: SpriteRenderer, base: string, pack: CharPack): Promise<CharArt>;
  // kadro.ts
  const BUILTIN = ['pehlivan'] as const;
  function preloadRoster(r: SpriteRenderer): void;                 // main.ts'ten; paketi çeker, registerFighter, dokuları yükler
  function artOf(index: number): CharArt | null;                   // dokular hazırsa
  function whenArt(index: number): Promise<CharArt | null>;
  function packOf(index: number): CharPack;                        // kukla için KUKLA_PACK
  function chooseChars(search: string, indexOf: (id: string) => number): [number, number];
  // cizim.ts
  function createCharDrawer(r: SpriteRenderer): {
    draw(art: CharArt, d: FighterDef, f: Fighter, footX: number, footY: number, K: number, color: number, alpha: number): string;
  };                                                               // footX/footY tampon pikseli; döndürdüğü canlandırma adı
  // render.ts (FightView'a ek)
  setArt(i: 0 | 1, art: CharArt | null, color: number): void;
  drawn(i: 0 | 1): string;                                         // son çizilen canlandırma adı ya da 'kutu'
  ```
  `chooseChars`: `?kadro=a` → [a, a]; `?kadro=a,b` → [a, b]; tanımsız/bilinmeyen id → o taraf için varsayılan;
  varsayılan: `pehlivan` kayıtlıysa [p, p], değilse [0, 0]. Renk: P1 0; P2 aynı karakterse 1, değilse 0.
  Görünüm `release()` paket dokularını bırakmaz (kadronundur). Antrenman ikinci koltuk etiketi `ROSTER[chars[1]].name`.
  `__dovus()` ek alanlar: `kadro: [id0, id1]`, `gorsel: [drawn(0), drawn(1)]`. `window.__kadro()` → yüklü id'ler ve doku durumu.

- [ ] **Step 1: Write the failing tests**
  - `kadro.test.ts` — `chooseChars`: `''` + pehlivan kayıtlı → [1,1]; kayıtsız → [0,0]; `'?kadro=kukla'` → [0,0];
    `'?kadro=pehlivan,kukla'` → [1,0]; `'?kadro=yok'` → varsayılan.
  - `e2e/karakter.spec.ts` (chromium, `page.clock`):
    a) `__kadro()` pehlivan dokuları hazır olana dek bekle → Antrenman → `__dovus().kadro` `['pehlivan','pehlivan']`,
       `gorsel[0] === 'bekle'`; hafif yumruk tuşu → birkaç karede `gorsel[0] === 'hafif_yumruk'`; dövüş karelerinde
       `__perf().uploads === 0`.
    b) paket isteği 404 (route ile) → Antrenman açılır, `kadro` `['kukla','kukla']`, `gorsel[0] === 'kutu'`.
    c) Antrenman'dan ana menüye dönüp yeniden gir → `gorsel[0]` yine 'bekle' (dokular bırakılmadı).
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/karakter/kadro.test.ts` ve
  `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm -s e2e --project=chromium e2e/karakter.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** yukle/kadro/cizim; render.ts'te dövüşçü çiziminde `art` varsa gölge (`art.shadow`
  yarıçaplı) + `drawer.draw`, yoksa bugünkü kutular; Antrenman kutu çizgileri iki durumda da. screen.ts'te
  `initialState({..., chars: chooseChars(location.search, rosterIndex)})`, `whenArt` gelince `view.setArt`.
  Sprite çizimi: `s = art.scale * K`; sağa bakarken `left = footX + dx*s`, sola bakarken `left = footX - (dx + w)*s`
  ve `flip`; `top = footY + dy*s*sy`, `h*s*sy`; renk `art.colors[color].rgb` null değilse maske + tint.
- [ ] **Step 4: Run** Step 2 komutları + `pnpm test` + `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm -s e2e --project=chromium --project=olcum-chromium` — Expected: hepsi PASS.
- [ ] **Step 5: Commit** `feat(dovus): pehlivan oyunda kendi çizimiyle — paketten yüklenen resimli dövüşçü`

### Task 6: Yayın ve gözle doğrulama

- [ ] **Step 1:** `pnpm lint && pnpm typecheck && pnpm test` — Expected: temiz.
- [ ] **Step 2:** push → CI yeşil → `gh workflow run smoke.yml --ref gorsel-kanit -f url=https://gorsel-kanit-dovus-oyunu.poverapizzeria.workers.dev -f expect_version=<sha7>` — Expected: başarılı.
- [ ] **Step 3:** Emir'in bilgisayarındaki tarayıcıda Antrenman: bekle/yürü/koş/saldırılar/darbe, sola bakış, P2 kızıl;
  `__perf()` fps ≥ 60, p99 makul, uploads 0. Ekran görüntüsüyle bak.
