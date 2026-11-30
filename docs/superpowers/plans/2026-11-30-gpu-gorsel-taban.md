# GPU görsel taban — uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Gerçek oyunun çizimini ekran kartına taşımak (WebGL2, yedek Canvas 2D) ve Kapadokya sahnesini gerçek dövüşe koymak.

**Architecture:** Yeni genel paket `@dovus/render` (çizici arayüzü, iki arka uç, kalite denetimi). Uygulama tek çizici
açar, ekranlar onu kullanır. Simülasyon değişmez; yalnız sahne ölçü sabitleri HD sahne standardına uyar.

**Tech Stack:** TypeScript, WebGL2, Vitest, Playwright (Chromium SwiftShader + Firefox yedek yol).

**Spec:** `docs/superpowers/specs/2026-11-30-gpu-onceligi-ve-gorsel-taban-design.md`

## Global Constraints

- Simülasyon saf kalır; çizim durumu yalnız okur.
- Oyun döngüsünde karede bellek ayırma yok; karede doku yükleme yok.
- Tuval arka tamponu en çok 2560×1440.
- `STAGE_W` = 1200, `FLOOR_Y` = 475; sahne sanatı 2400×1080, zemin 950.
- Kullanıcıya görünen metin Türkçe.

## Review Focus

1. WebGL2 olmayan tarayıcı (Firefox CI): oyun açılmalı, menü ve dövüş yedek çizicide oynanmalı.
2. WebGL bağlamı kaybolunca (sürücü sıfırlama) sayfa kendini toparlamalı.
3. Pencere boyutu değişince ve tam ekrana geçince arka tampon ve ölçek doğru güncellenmeli; görüntü bulanıklaşmamalı.
4. Sekme gizlenip dönünce kalite denetimi yanlışlıkla çözünürlüğü düşürmemeli (uzun kare aralıkları yok sayılır).
5. Ekranlar arası geçişte (menü ↔ dövüş) doku sızıntısı olmamalı: sahne dokuları bir kez yüklenip tekrar kullanılmalı.

---

### Task 1: `@dovus/render` paketi

**Files:** Create `packages/render/{package.json,tsconfig.json}`, `packages/render/src/{index.ts,types.ts,gl.ts,canvas.ts,quality.ts,quality.test.ts,stats.ts,stats.test.ts,timer.ts}`; Modify `apps/game/package.json`, `apps/game/src/gorsel-kanit/*` (paketten içe aktar).

**Interfaces (Produces):**
- `interface SpriteRenderer { readonly kind: 'webgl2' | 'canvas2d'; begin(w,h): void; texture(src, o?): Tex; quad(...); sprite(...); rect(...); image(...); target(size): Target | null; bindTarget(t: Target | null, w, h, clear): void; flush(): void; finish(): void; readonly stats: RenderStats; }`
- `createRenderer(canvas: HTMLCanvasElement, opts?: { force2d?: boolean }): SpriteRenderer`
- `class QualityController { constructor(o?: Partial<QualityOpts>); push(frameMs: number, budgetMs: number): number /* scale */; readonly scale: number }`
- `class FrameStats { push(ms: number): void; get fps(): number; get p50(): number; get p99(): number }`
- `class GpuTimer { constructor(gl: WebGL2RenderingContext); begin(): void; end(): void; poll(): number | null /* ms */ }`

Tests: `quality.test.ts` — bütçe aşımında 1 sn içinde bir kademe düşer; 3 sn bol payda bir kademe çıkar; 250 ms üstü kareler yok sayılır; en alt/üst sınır aşılmaz; düş-çık titreşimi olmaz. `stats.test.ts` — ortanca, %99, FPS.

### Task 2: Sahne ölçüleri

**Files:** Modify `packages/fight/src/stage.ts`, testler (`determinism.test.ts` altın değerler, gerekirse `movement.test.ts`, `round.test.ts`), `apps/game/src/hiz-testi/render.ts` gerekiyorsa.

Test: mevcut testler yeni sabitlerle; altın değerler bilerek güncellenir.

### Task 3: Sahne modülü (Kapadokya)

**Files:** Create `apps/game/src/sahne/{kapadokya.ts,effects.ts}` (görsel kanıttaki `stage.ts` ve `effects.ts` buraya taşınır, `SpriteRenderer` üzerinden), `apps/game/public/sahneler/kapadokya/*` (görsel kanıttaki sahne dosyaları taşınır); Modify `apps/game/src/gorsel-kanit/*` (yeni yerden kullanır).

**Produces:** `loadKapadokya(r: SpriteRenderer): Promise<StageView>`; `StageView { meta; draw(r, camPx, t, scale, ox, oy): void; step(frame): void; cheer(power): void }`; `bakeFx(r): FxAtlas`; `drawEffect(r, A, e, cam, a)`.

### Task 4: Gerçek dövüş ekranı GPU'da

**Files:** Modify `apps/game/src/main.ts`, `screens/manager.ts` (ScreenCtx'e `renderer`), `viewport/fit.ts`, `viewport/scale.ts` (+test), `dovus/render.ts` (GPU çizimi), `dovus/screen.ts` (önceki durum, ara değerleme, sahne yükleme), `menu/start.ts` (2D temizleme yerine çizici), e2e `shell.spec.ts`.

**Consumes:** Task 1–3.

Tests: `scale.test.ts` — pencereyi dolduran 16:9 (1366×768 → 1365×768 ortalı); arka tampon boyutu hesap fonksiyonu (DPR, kalite katı, 2560×1440 sınırı). e2e: menü → Versus → dövüş; çizim çağrısı ≤ 64, dövüşte doku yükleme 0; `__perf.kind` Chromium'da `webgl2`.

### Task 5: Performans kapıları ve HUD

**Files:** Modify `dovus/hud.ts` (can dolgusu `transform: scaleX`), `style.css`/`kit.css` gerekirse; Create `apps/game/src/perf/overlay.ts` (F3); e2e `perf.spec.ts`.

### Task 6: Doğrulama ve teslim

Biçim, lint, tip, birim, tam e2e; ekran görüntüleriyle görsel kontrol; push, CI, duman testi; Emir'in bilgisayarında `__perf` ölçümü.
