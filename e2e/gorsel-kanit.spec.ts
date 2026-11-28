import { expect, test } from '@playwright/test';

// Görsel kanıt denemesi: sayfa açılır, varlıklar yüklenir, vuruş isabet eder, boy seçenekleri değişir.
test('görsel kanıt sayfası çalışır: yürüme, vuruş, boy ve renk seçenekleri', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/gorsel-kanit');
  await page.waitForFunction(() => (window as unknown as { __kanit?: unknown }).__kanit !== undefined, null, {
    timeout: 15000,
  });
  const read = () => page.evaluate(() => (window as unknown as { __kanit: { hits: number; size: string } }).__kanit);
  expect((await read()).size).toBe('xiii');
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1200);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('KeyU');
  await page.waitForTimeout(500);
  expect((await read()).hits).toBeGreaterThan(0);
  await page.keyboard.press('KeyI');
  await page.waitForTimeout(900);
  await page.keyboard.press('Digit3');
  await page.waitForTimeout(100);
  expect((await read()).size).toBe('buyuk');
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(100);
  expect((await read()).size).toBe('kucuk');
  await expect(page.locator('[data-kanit-bilgi]')).toContainText('KÜÇÜK');
  expect(errors).toEqual([]);
});
