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

type Hook = { hareket: string; adim: number; oynuyor: boolean; cizici: string; kombolar: string; kayitli: boolean };
const hook = (page: Page): Promise<Hook> =>
  page.evaluate(() => (window as unknown as { __studyo: () => Hook }).__studyo());

async function openEditor(page: Page, move: string): Promise<void> {
  await page.getByTestId('kart-pehlivan').getByRole('button', { name: 'DÜZENLE' }).click();
  await expect(page.getByTestId('hareketler')).toBeVisible();
  await page.getByTestId('hareketler').getByRole('button', { name: move, exact: true }).click();
}

const value = (page: Page, key: string) => page.getByTestId(`kv-${key}`).getByRole('textbox');

async function exported(page: Page): Promise<{ fighter: { attacks: { box: { x: number } | null }[] } }> {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'DIŞA AKTAR' }).click(),
  ]);
  expect(dl.suggestedFilename()).toBe('pehlivan.pack.json');
  const stream = await dl.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

test('düzenleyici: başlangıç değişir, taslağa yazılır, geri alınır, yenileyince kalır', async ({ page }) => {
  await enter(page);
  await openEditor(page, 'Ağır Yumruk');
  await expect(value(page, 'startup')).toHaveValue('7');
  await page.getByRole('button', { name: 'Başlangıç artır' }).click();
  await expect(value(page, 'startup')).toHaveValue('8');
  await page.keyboard.press('Control+z');
  await expect(value(page, 'startup')).toHaveValue('7');
  await page.keyboard.press('Control+Shift+z');
  await expect(value(page, 'startup')).toHaveValue('8');
  await expect(page.getByTestId('kayit')).toContainText('Kaydedildi');
  await expect.poll(async () => (await hook(page)).kayitli).toBe(true);
  await page.reload();
  await expect(page.getByTestId('kart-pehlivan')).toContainText('TASLAK');
  await openEditor(page, 'Ağır Yumruk');
  await expect(value(page, 'startup')).toHaveValue('8');
});

test('düzenleyici: düzenlemeden hemen sonra sayfa yenilense de değişiklik kaybolmaz', async ({ page }) => {
  await enter(page);
  await openEditor(page, 'Ağır Yumruk');
  await expect(value(page, 'startup')).toHaveValue('7');
  await page.getByRole('button', { name: 'Başlangıç artır' }).click();
  await expect(value(page, 'startup')).toHaveValue('8');
  await page.reload();
  await expect(page.getByTestId('kart-pehlivan')).toContainText('TASLAK');
  await openEditor(page, 'Ağır Yumruk');
  await expect(value(page, 'startup')).toHaveValue('8');
});

test('düzenleyici: kombolar arka planda sınanır; kare verisi bozulunca kırmızıya döner', async ({ page }) => {
  await enter(page);
  await openEditor(page, 'Hafif Yumruk');
  const chip = page.getByTestId('dogrulayici');
  await expect(chip).toHaveText('3 / 3 kombo gerçek', { timeout: 30_000 });
  await value(page, 'hitstun').fill('1');
  await value(page, 'hitstun').press('Enter');
  await expect(chip).not.toHaveText('3 / 3 kombo gerçek', { timeout: 30_000 });
  await expect(chip).toHaveClass(/st-cip--bad/);
});

test('düzenleyici: vuruş kutusu sürüklenir, dosyaya yazılır, tek adımda geri alınır', async ({ page }) => {
  await enter(page);
  await openEditor(page, 'Ağır Yumruk');
  const before = (await exported(page)).fighter.attacks[2]?.box?.x ?? 0;
  const ui = await page.locator('#arayuz').boundingBox();
  const scale = (ui?.width ?? 1920) / 1920;
  const box = await page.getByTestId('kutu-hit').boundingBox();
  if (!box) throw new Error('kutu yok');
  const sx = box.x + box.width / 2;
  const sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(sx + (36 * scale * k) / 6, sy);
  await page.mouse.up();
  expect((await exported(page)).fighter.attacks[2]?.box?.x).toBe(before + 20);
  await page.keyboard.press('Control+z');
  expect((await exported(page)).fighter.attacks[2]?.box?.x).toBe(before);
});

test('düzenleyici: yer tutucu hareket uyarı gösterir, kare verisi yine düzenlenir', async ({ page }) => {
  await enter(page);
  await openEditor(page, 'Hafif Tekme');
  await expect(page.getByTestId('yer-tutucu')).toBeVisible();
  await expect(page.getByTestId('zaman')).toHaveAttribute('aria-disabled', 'true');
  await value(page, 'startup').fill('6');
  await value(page, 'startup').press('Enter');
  await expect(value(page, 'startup')).toHaveValue('6');
});

test('düzenleyici: kare ekran kartında çizilir (yoksa yedek çizici); oynat ilerletir, dur durdurur', async ({
  page,
  browserName,
}) => {
  await enter(page);
  await openEditor(page, 'Bekle');
  // Chromium'da ekran kartı (SwiftShader); CI Firefox'unda WebGL2 yok, yedek 2D çizici
  await expect
    .poll(async () => (await hook(page)).cizici)
    .toMatch(browserName === 'chromium' ? /^webgl2$/ : /^(webgl2|canvas2d)$/);
  await page.getByRole('button', { name: 'Oynat' }).click();
  const a = (await hook(page)).adim;
  await expect.poll(async () => (await hook(page)).adim, { timeout: 5000 }).not.toBe(a);
  await page.getByRole('button', { name: 'Durdur' }).click();
  const b = (await hook(page)).adim;
  await page.waitForTimeout(400);
  expect((await hook(page)).adim).toBe(b);
});
