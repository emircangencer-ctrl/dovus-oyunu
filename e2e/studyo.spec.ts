/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';

/** Karakter Stüdyosu: yönetici girişi, karakter kartları, hareket düzenleyici. */

const KEY = 'e2e-deneme-anahtari';

async function enter(page: Page): Promise<void> {
  await page.goto('/studyo');
  await page.getByLabel('Yönetici anahtarı').fill(KEY);
  await page.getByRole('button', { name: 'GİR' }).click();
  await expect(page.getByTestId('kart-pehlivan')).toBeVisible();
}

test('giriş: yanlış anahtar reddedilir, doğrusu kartları açar, yenileyince sormaz', async ({ page }) => {
  await page.goto('/studyo');
  await page.getByLabel('Yönetici anahtarı').fill('yanlis');
  await page.getByRole('button', { name: 'GİR' }).click();
  await expect(page.getByRole('alert')).toHaveText('Anahtar yanlış.');
  await page.getByLabel('Yönetici anahtarı').fill(KEY);
  await page.getByRole('button', { name: 'GİR' }).click();
  await expect(page.getByTestId('kart-pehlivan')).toBeVisible();
  await expect(page.getByTestId('kart-kukla')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('kart-pehlivan')).toBeVisible();
  await expect(page.getByLabel('Yönetici anahtarı')).toHaveCount(0);
});

test('pehlivan kartı: hazır hareket sayısı ve kombolar', async ({ page }) => {
  await enter(page);
  const card = page.getByTestId('kart-pehlivan');
  await expect(card).toContainText('11 / 36 hazır');
  await expect(card).toContainText('3 / 3 gerçek', { timeout: 30_000 });
});
