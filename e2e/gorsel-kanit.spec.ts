import { expect, test } from '@playwright/test';

// Görsel kanıt denemesi: sayfa açılır, varlıklar yüklenir, vuruş isabet eder, boy/renk/çizim seçenekleri değişir.
test('görsel kanıt sayfası çalışır: yürüme, vuruş, boy, renk ve çizim seçenekleri', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/gorsel-kanit');
  await page.waitForFunction(() => (window as unknown as { __kanit?: unknown }).__kanit !== undefined, null, {
    timeout: 15000,
  });
  type K = { hits: number; size: string; anim: string; pixel: boolean; speed: number };
  const read = () => page.evaluate(() => (window as unknown as { __kanit: K }).__kanit);
  expect((await read()).size).toBe('buyuk');
  expect((await read()).speed).toBe(2);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(300);
  expect((await read()).anim).toBe('yuru_ileri');
  await page.waitForTimeout(2500);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('KeyU');
  await page.waitForTimeout(700);
  expect((await read()).hits).toBeGreaterThan(0);
  await page.keyboard.press('KeyL');
  await page.waitForTimeout(2500);
  expect((await read()).hits).toBeGreaterThan(1);
  await page.keyboard.press('Digit1');
  await page.keyboard.press('KeyP');
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(150);
  expect((await read()).size).toBe('kucuk');
  expect((await read()).pixel).toBe(true);
  await expect(page.locator('[data-kanit-bilgi]')).toContainText('KÜÇÜK');
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(100);
  expect((await read()).speed).toBe(1);
  expect(errors).toEqual([]);
});
