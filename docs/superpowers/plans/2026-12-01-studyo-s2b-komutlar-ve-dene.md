# Stüdyo S2b — Komutlar ve kombolar, Dene — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emir Stüdyo'da özel hareket komutlarını ve kombolarını düzenler, doğrulayıcının nedenini ve çaresini okur; "Dene" ile taslak karakteri gerçek Antrenman'da oynar, sayıları dövüşürken değiştirir, yaptığı komboyu tek tuşla listeye ekler.

**Architecture:** Stüdyo oturumu (`oturum.ts`) karakter başına tek geçmiş ve kayıt tutar; düzenleyici, Komutlar ve Dene aynı taslağı paylaşır. Dene, oyunun dövüş ekranını (`createFightScreen`) Stüdyo seçenekleriyle (taslak kadro ve çizim, hız, kare kare, adım dinleyicisi, katman) çalıştırır; oyunun kendi davranışı değişmez. Doğrulayıcı kombo oynatmasından vuruşlar arası boşlukları çıkarır ve Türkçe öneri üretir.

**Tech Stack:** TypeScript, Vitest, Playwright, WebGL2.

**Spec:** `docs/superpowers/specs/2026-12-01-karakter-studyosu-design.md` (4.5, 5/S2). Onaylı ekranlar: 20 (Komutlar ve kombolar), 21 (Dene).

## Global Constraints

- Oyunun dövüş ekranı seçeneksiz çağrıldığında bugünkü gibi davranır (tüm oyun e2e testleri değişmeden geçer).
- Dene'deki sayı değişikliği bir sonraki oyun adımında geçerlidir (kadro yerinde güncellenir); doku yeniden yüklenmez.
- Hız: 1, ½, ¼; kare kare: P her basışta tek adım. Kutular Antrenman'daki gibi açık; KUTULAR düğmesi kapatır.
- Komut ön ayarları: ↓↘→ (QCF), →↓↘ (DP), ↓↙← (QCB); tuş grupları: YUMRUK (HY|AY), TEKME (HT|AT).
- Kombo kaydı yalnız yerde başlayan dizilerde; havada saldırı içeren dizi "kaydedilemez" der.
- Yeni özel hareket / imza kombo ekleme bu adımda yok ("YAKINDA"); var olanlar düzenlenir, adlandırılır, silinir (kombo ve imza kombo).
- Türkçe arayüz, Biome ve `pnpm typecheck` temiz.

## Review Focus

1. Dene'den çıkıp düzenleyiciye dönünce, Dene'de yapılan değişiklik düzenleyicide görünür ve Ctrl+Z ile geri alınır (paylaşılan geçmiş).
2. Dene'de Esc menüsü "STÜDYO'YA DÖN" der ve oyun menüsüne değil Stüdyo'ya döner.
3. Komut değiştirilince o komutu kullanan kombo kırmızıya döner ve öneri gösterir (çökmez).
4. Kare kare kipte oyun adımı yalnız P ile ilerler; hız ¼'te dört kat yavaş.
5. Kayıt: kombo bitmeden (sayaç düşmeden) EKLE kapalı; havada saldırıda "kaydedilemez".

---

### Task 1: Doğrulayıcı açıklaması

**Files:** Modify `packages/fight/src/validator.ts`, `validator.test.ts`; `apps/game/src/studyo/dogrula.ts`, `dogrula.test.ts`

**Interfaces:**
- Produces: `ComboRun` ek alanlar `hitFrames: number[]` (isabet kareleri), `hitAttacks: number[]` (o karede saldıranın saldırı sırası), `gaps: number[]` (vuruş i ile i+1 arasında savunanın serbest kaldığı kare sayısı; serbest = IDLE, WALK_F, WALK_B, CROUCH).
  `Verdict` ek alan `advice: string` (ok ise ''). `escapes` metni: `"<kaçış> (ilk vuruştan N kare sonra)"`.
  Öneri: boşluk > 0 → `"<j>. ile <j+1>. vuruş arasında <n> kare boşluk: <saldırı j> sersemletmesini <n> artır ya da <saldırı j+1> başlangıcını <n> kısalt."`; vuruş eksik → `"Kusursuz oynatmada <h> / <beklenen> vuruş: saldırı ulaşmıyor ya da bağlanmıyor."`; hata → `"Kombo adımları okunamadı."`.

- [ ] **Step 1: Failing tests:** `validator.test`: kuklanın gerçek kombolarında `gaps` hep 0 ve `hitFrames.length === maxCombo`; Hafif Yumruk sersemletmesi 1 yapılmış kuklada ilk kombonun `gaps[0] > 0`. `dogrula.test`: aynı bozulmada `advice` "kare boşluk" ve "Hafif Yumruk" içerir; `escapes[0]` /ilk vuruştan \d+ kare sonra/.
- [ ] **Step 2: Run** `pnpm vitest run packages/fight/src/validator.test.ts apps/game/src/studyo/dogrula.test.ts` — FAIL.
- [ ] **Step 3: Implement.** **Step 4:** PASS. **Step 5: Commit** `feat(studyo): doğrulayıcı nedenini ve çaresini söyler`

### Task 2: Stüdyo oturumu (paylaşılan geçmiş ve kayıt)

**Files:** Create `apps/game/src/studyo/oturum.ts`, `oturum.test.ts`; Modify `duzenleyici.ts`, `sahne.ts`, `index.ts`

**Interfaces:**
- Produces:
  ```ts
  type Session = { readonly id: string; readonly base: string; readonly builtin: CharPack; readonly hist: History;
    commit(p: CharPack): boolean; undo(): boolean; redo(): boolean; reset(): Promise<void>;
    readonly dirty: boolean; readonly savedAt: Date | null; flush(): void; leave(): void;
    subscribe(fn: () => void): () => void };
  function openSession(id: string, store: DraftStore): Promise<Session>;  // taslak varsa ondan
  // StudioCtx'e: session(id: string): Promise<Session>  (oturum sayfa boyunca bir kez açılır)
  ```
  Kayıt kuralları S2a'dan taşınır: değişiklikten 250 ms sonra yaz, gizlenince yaz, sayfa kapanırken `saveNow`.

- [ ] **Step 1: Failing tests** (`memoryStore`): commit → `flush()` sonrası store'da yeni paket; iki abone bildirim alır; `reset()` taslağı siler, geçmiş yerleşikle başlar; değişmeyen commit false döner.
- [ ] **Step 2: Run** `pnpm vitest run apps/game/src/studyo/oturum.test.ts` — FAIL.
- [ ] **Step 3: Implement**; düzenleyici kendi geçmiş/kayıt kodunu bırakıp oturumu kullanır.
- [ ] **Step 4:** birim + `e2e/studyo.spec.ts` — PASS. **Step 5: Commit** `refactor(studyo): ekranlar tek oturumu paylaşır`

### Task 3: Kombo kaydı

**Files:** Create `apps/game/src/studyo/kayit.ts`, `kayit.test.ts`

**Interfaces:**
- Produces:
  ```ts
  function inputFor(d: FighterDef, attack: number, prev: number | null): ComboInput | null;  // havada → null
  function comboFromAttacks(d: FighterDef, attacks: number[], hits: number, range: number, name: string): ComboSpec | null;
  type LastCombo = { attacks: number[]; hits: number; range: number };
  function createRecorder(): { step(s: FightState): void; readonly current: LastCombo | null; readonly inCombo: boolean };
  ```
  Eşleme: özel hareket → `{motion, button: en düşük bit}`; imza kombo adımı (önceki saldırı o dizinin bir önceki adımıysa) → `{button}`; ayakta normal → `{button}`; çömelik → `{dir: DOWN, button}`; havada → null. Kaydedici: P2 kombo sayacı 0→1 olunca dizi P1'in o anki saldırısıyla başlar, sayaç > 0 iken P1'in her yeni saldırı başlangıcı eklenir, sayaç 0'a düşünce `current` = son dizi (en az 2 vuruş), `range` = başlangıçtaki mesafe (taban pikseli).

- [ ] **Step 1: Failing tests:** pehlivan kombo listesindeki üç kombonun saldırı dizisinden (`playCombo` ile değil, beklenen sıralarla: [0,2,1,DP], [2,3,ATEŞ], [cr LK, cr LK, cr LP, HÜCUM]) `comboFromAttacks` kombonun kendi `steps`'iyle aynı girdileri üretir ve `proveCombo` ok; havada saldırılı dizi → null; kaydedici sentetik durum dizisiyle `current.attacks` ve `hits` doğru.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(studyo): dövüşte yapılan komboyu kaydetme`

### Task 4: Dövüş ekranı seçenekleri

**Files:** Modify `apps/game/src/dovus/screen.ts`

**Interfaces:**
- Produces:
  ```ts
  type Tempo = { scale: number; frozen: boolean; advance: number; boxes: boolean };
  interface FightOptions { chars?: readonly [number, number]; arts?: readonly [CharArt | null, CharArt | null];
    tempo?: Tempo; onStep?(s: FightState): void; overlay?: HTMLElement; exitLabel?: string; seat?: Device; onExit?(): void }
  function createFightScreen(ctx: ScreenCtx, mode: Mode, opts?: FightOptions): Screen & { setArt(i: 0 | 1, art: CharArt | null): void };
  ```
  `exitLabel` duraklatma ve son menüdeki "ANA MENÜYE DÖN" yerine; seçim `onExit` varsa onu, yoksa menüyü açar. `seat` verilirse katılma atlanır.

- [ ] **Step 1:** Mevcut tüm oyun e2e testleri (davranış değişmez) Task 5'in Dene testleriyle birlikte sınanır.
- [ ] **Step 2: Implement.** **Step 3: Run** `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm -s e2e --project=chromium` — PASS. **Step 4: Commit** `feat(dovus): dövüş ekranı Stüdyo seçenekleri (kadro, hız, kare kare, katman)`

### Task 5: Dene ekranı

**Files:** Create `apps/game/src/studyo/dene.ts`; Modify `index.ts`, `duzenleyici.ts`, `karakterler.ts`, `studyo.css`, `e2e/studyo.spec.ts`

**Interfaces:**
- Consumes: Task 2–4; `createDisplay`, `loadArt`, `registerFighter`.
- Produces: `createDene(id: string, ctx: StudioCtx): StudioScreen` (tasarım 21). `StudioScreen` ek alan `display?: Display` (sığdırma çizim tamponunu da ayarlar). Panel: SON HAREKET adı + Başlangıç/Vuruş/Toparlanma/Sersemletme sayaçları (canlı), Vuruşta/Blokta; GÖRÜNÜM: KUTULAR, 1×, ½, ¼, KARE KARE; SON KOMBO: vuruş sayısı + tuş dizisi, KOMBO OLARAK EKLE; STÜDYO'YA DÖN. Değişiklikte bildirim: "Anında uygulandı: <hareket> <alan> <eski> → <yeni>". `__studyoDene()` → `{ son, kare, hiz, kombo }`.

- [ ] **Step 1: Failing e2e:** a) düzenleyicide DENE → dövüş (katılmasız) ve panel; U → "Hafif Yumruk"; Başlangıç › → bildirim "Anında uygulandı"; STÜDYO'YA DÖN → düzenleyicide Hafif Yumruk başlangıcı yeni değer, Ctrl+Z eski. b) ¼ → 1 sn'de oyun karesi ~15; KARE KARE → bekle değişmez, P → +1. c) Pehlivan Üçlüsü + Ejder Yumruğu klavyeyle → SON KOMBO "4 vuruş"; EKLE → Komutlar'da yeni kombo, doğrulayıcı yeşil. d) Esc → menüde "STÜDYO'YA DÖN".
- [ ] **Step 2–4:** FAIL → implement → PASS (+ tüm e2e). **Step 5: Commit** `feat(studyo): Dene — taslak karakter gerçek dövüşte, canlı ayar ve kombo kaydı`

### Task 6: Komutlar ve kombolar ekranı

**Files:** Create `apps/game/src/studyo/komutlar.ts`; Modify `model.ts` (+test), `index.ts`, `duzenleyici.ts` (sekmeler), `studyo.css`, `e2e/studyo.spec.ts`

**Interfaces:**
- Produces (model): `setSpecialMotion(p, i, preset: 'QCF' | 'DP' | 'QCB')`, `setSpecialButtons(p, i, group: 'YUMRUK' | 'TEKME')`, `renameSpecial(p, i, name)`, `renameTargetCombo(p, i, name)`, `removeTargetCombo(p, i)`, `renameCombo(p, i, name)`, `removeCombo(p, i)`, `addCombo(p, spec)`, `motionPreset(m: Motion): 'QCF' | 'DP' | 'QCB' | null`. Adlar kırpılır, boş ad yok sayılır.
  `createCommands(id, ctx): StudioScreen` (tasarım 20). Sekmeler: HAREKETLER ↔ KOMUTLAR VE KOMBOLAR çalışır; VİDEODAN EKLE, SÜRÜMLER "YAKINDA".

- [ ] **Step 1: Failing tests:** model birim (her işlev, değişmeyende aynı nesne, `motionPreset`); e2e: Ateş Topu komutu ‹ › ile ↓↙← → "Çift Darbe → Ateş Topu" kırmızı + öneri; geri al → yeşil; kombo adını değiştir → yenileyince kalır; kombo sil (iki tık) → liste 2.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(studyo): Komutlar ve kombolar — komut, ad, kombo listesi ve öneriler`

### Task 7: Yayın ve doğrulama

- [ ] Tam doğrulama (lint, typecheck, birim, e2e), push, CI, smoke; ekran görüntüleriyle tasarım 20–21 karşılaştırması; Emir'e kısa teslim.
