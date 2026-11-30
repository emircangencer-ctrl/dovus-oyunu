import { expect, test } from '@playwright/test';

// Görsel kanıt denemesi: sayfa açılır, varlıklar yüklenir, vuruş isabet eder, boy/renk/çizim seçenekleri değişir.
test('görsel kanıt sayfası çalışır: yürüme, vuruş, boy, renk ve çizim seçenekleri', async ({ page }) => {
  // yazılımla çizen test tarayıcısında HD sahne yavaştır
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/gorsel-kanit');
  await page.waitForFunction(() => (window as unknown as { __kanit?: unknown }).__kanit !== undefined, null, {
    timeout: 15000,
  });
  type K = { hits: number; size: string; anim: string; pixel: boolean; webgl: boolean };
  const read = () => page.evaluate(() => (window as unknown as { __kanit: K }).__kanit);
  // WebGL2'si olmayan test tarayıcısında sayfa uyarı gösterir; çizim denetlenemez
  test.skip(!(await read()).webgl, 'Bu test tarayıcısında WebGL2 yok');
  expect((await read()).size).toBe('buyuk');
  await page.keyboard.down('ArrowRight');
  // yazılımla çizen test tarayıcısında kareler yavaş: sabit bekleme yerine durum gelene kadar yokla
  await expect.poll(async () => (await read()).anim, { timeout: 10_000 }).toBe('yuru_ileri');
  await page.waitForTimeout(2500);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('KeyU');
  await expect.poll(async () => (await read()).hits, { timeout: 10_000 }).toBeGreaterThan(0);
  // yumruk bitmeden basılan özel hareket yok sayılır: önce bekleme duruşuna dönsün
  await expect.poll(async () => (await read()).anim, { timeout: 10_000 }).toBe('bekle');
  await page.keyboard.press('KeyL');
  await expect.poll(async () => (await read()).hits, { timeout: 15_000 }).toBeGreaterThan(1);
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyP');
  await page.keyboard.press('KeyG');
  await expect.poll(async () => (await read()).size, { timeout: 10_000 }).toBe('kucuk');
  await expect.poll(async () => (await read()).pixel, { timeout: 10_000 }).toBe(true);
  await expect(page.locator('[data-kanit-bilgi]')).toContainText('KÜÇÜK');
  expect(errors).toEqual([]);
});
