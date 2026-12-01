/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';

/** Çizim özeti (window.__perf). */
interface Perf {
  kind: 'webgl2' | 'canvas2d';
  calls: number;
  quads: number;
  uploads: number;
  gpuMs: number | null;
  quality: number;
  fps: number;
  backing: [number, number];
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve();
  });
});

const perf = (page: Page): Promise<Perf> => page.evaluate(() => (window as unknown as { __perf: () => Perf }).__perf());
const kuklaCan = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __dovus: () => { can: [number, number] } }).__dovus().can[1]);

/** Ana menüden Antrenman'a (ya da Versus'ta kuklaya karşı) gir, klavyeyle katıl. */
async function training(page: Page, query = '', versus = false): Promise<void> {
  await page.goto(`/?kadro=kukla${query.replace('?', '&')}`);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ana-menu')).toBeVisible();
  for (let k = 0; k < (versus ? 1 : 4); k++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.press('u');
  if (versus) await page.keyboard.press('Enter');
  await expect(page.getByTestId('hud')).toBeVisible();
}

/** Kuklaya yürüyüp vur (kısa dövüş). */
async function brawl(page: Page, rounds: number): Promise<void> {
  for (let k = 0; k < rounds; k++) {
    await page.keyboard.down('d');
    await page.waitForTimeout(150);
    await page.keyboard.up('d');
    await page.keyboard.press('i');
    await page.waitForTimeout(250);
  }
}

test('dövüş ekran kartında: az çizim çağrısı, dövüş sırasında doku yüklemesi yok', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await training(page);
  // sahne dokuları yüklenip bağlansın
  await expect.poll(async () => (await perf(page)).calls, { timeout: 15_000 }).toBeGreaterThan(10);
  const before = await perf(page);
  await brawl(page, 6);
  const after = await perf(page);
  expect(errors).toEqual([]);
  expect(after.uploads).toBe(before.uploads);
  // ölçüm kancası: yalnız çizim işinin kare başına süresi
  const bench = await page.evaluate(() =>
    (window as unknown as { __perfBench: (n: number, w: number, h: number) => Promise<{ ms: number }> }).__perfBench(
      3,
      640,
      360,
    ),
  );
  expect(bench.ms).toBeGreaterThan(0);
  // ölçümden sonra tampon eski boyutuna döner, dövüş sürer
  expect((await perf(page)).backing).toEqual(before.backing);
  if (after.kind !== 'webgl2') test.skip(true, 'Bu test tarayıcısında WebGL2 yok (yedek çizici)');
  expect(after.calls).toBeLessThanOrEqual(64);
  // tuvalde tek bağlam: WebGL2 varken 2D bağlam açılmamış olmalı
  expect(await page.locator('#oyun').evaluate((c: HTMLCanvasElement) => c.getContext('2d') === null)).toBe(true);
});

test('tuval yarım kare göstermez: düşük gecikme kipi kapalı, ekran tarayıcının çift tamponundan gelir', async ({
  page,
}) => {
  await training(page);
  const attrs = await page
    .locator('#oyun')
    .evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')?.getContextAttributes() ?? null);
  if (!attrs) test.skip(true, 'Bu test tarayıcısında WebGL2 yok (yedek çizici)');
  expect(attrs?.desynchronized).toBe(false);
});

test('WebGL2 olmasa da oynanır: yedek 2D çizicide dövüş çalışır', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Versus: kuklanın canı geri dolmaz, isabet kalıcı görülür
  await training(page, '?cizim=2d', true);
  expect((await perf(page)).kind).toBe('canvas2d');
  const full = await kuklaCan(page);
  for (let k = 0; k < 40 && (await kuklaCan(page)) >= full; k++) await brawl(page, 1);
  expect(await kuklaCan(page)).toBeLessThan(full);
  expect(errors).toEqual([]);
});

test('F3 performans göstergesini açıp kapatır', async ({ page }) => {
  await training(page);
  await page.keyboard.press('F3');
  await expect(page.getByTestId('perf')).toBeVisible();
  await expect(page.getByTestId('perf')).toContainText('FPS');
  await page.keyboard.press('F3');
  await expect(page.getByTestId('perf')).toBeHidden();
});
