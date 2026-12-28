/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';

/** Resimli dövüşçü: paketten yüklenen pehlivan gerçek dövüşte kendi çizimiyle. */

interface Ozet {
  kadro: [string, string];
  gorsel: [string, string];
  vurus: [number, number];
}
type Kadro = Record<string, { paket: boolean; doku: boolean; hata: boolean }>;

const ozet = (page: Page): Promise<Ozet> =>
  page.evaluate(() => (window as unknown as { __dovus: () => Ozet }).__dovus());
const kadro = (page: Page): Promise<Kadro> =>
  page.evaluate(() => (window as unknown as { __kadro?: () => Kadro }).__kadro?.() ?? {});
const uploads = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __perf: () => { uploads: number } }).__perf().uploads);

async function until(page: Page, done: (o: Ozet) => boolean, max = 60): Promise<Ozet> {
  for (let k = 0; k < max; k++) {
    await page.clock.runFor(17);
    const o = await ozet(page);
    if (done(o)) return o;
  }
  throw new Error(`koşul gelmedi: ${JSON.stringify(await ozet(page))}`);
}

/** Başlıktan Antrenman'a; klavyeyle katıl. */
async function enterTraining(page: Page): Promise<void> {
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await expect(page.getByTestId('ana-menu')).toBeVisible();
  for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await page.keyboard.press('u');
  await page.clock.runFor(200);
  await expect(page.getByTestId('hud')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve();
  });
});

test('ANTRENMAN: pehlivan kendi çiziminde bekler ve hafif yumruk atar; karede doku yüklenmez; menüden dönünce yine resimli', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.goto('/');
  await expect.poll(async () => (await kadro(page)).pehlivan?.doku, { timeout: 60_000 }).toBe(true);
  await page.clock.runFor(300);
  await enterTraining(page);

  let o = await until(page, (s) => s.gorsel[0] !== 'kutu');
  expect(o.kadro).toEqual(['pehlivan', 'pehlivan']);
  expect(o.gorsel).toEqual(['bekle', 'bekle']);
  // doku yükleme sayacı toplamdır: dövüş boyunca artmamalı
  const u0 = await uploads(page);

  await page.keyboard.press('u');
  o = await until(page, (s) => s.gorsel[0] === 'hafif_yumruk', 30);
  expect(o.vurus[0]).toBe(0);
  await page.clock.runFor(17);
  expect(await uploads(page)).toBe(u0);

  // duraklat → ana menü → yeniden Antrenman: paylaşılan dokular hâlâ yerinde
  await page.clock.runFor(600);
  await page.keyboard.press('Escape');
  await page.clock.runFor(500);
  await expect(page.getByTestId('durak')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await expect(page.getByTestId('ana-menu')).toBeVisible();
  await page.getByTestId('menu-secenek').nth(4).click();
  await page.clock.runFor(100);
  await page.keyboard.press('u');
  await page.clock.runFor(200);
  await expect(page.getByTestId('hud')).toBeVisible();
  o = await until(page, () => true);
  expect(o.gorsel).toEqual(['bekle', 'bekle']);
  // pehlivan dokuları yeniden yüklenmedi (yalnız ekrana özgü gölge dokusu yeniden yapılır)
  expect(await uploads(page)).toBeLessThanOrEqual(u0 + 1);
});

test('paket yüklenemezse oyun kuklayla açılır', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('**/karakterler/pehlivan/pack.json', (r) => r.fulfill({ status: 404, body: '' }));
  await page.clock.install();
  await page.goto('/');
  await expect.poll(async () => (await kadro(page)).pehlivan?.hata, { timeout: 30_000 }).toBe(true);
  await page.clock.runFor(300);
  await enterTraining(page);
  const o = await until(page, () => true);
  expect(o.kadro).toEqual(['kukla', 'kukla']);
  expect(o.gorsel).toEqual(['kutu', 'kutu']);
  await expect(page.getByTestId('koltuk-p2')).toHaveText('KUKLA');
});

type Sinav = { sikisik: boolean; renk: number; boyali: number; opak: number; bayt: number; ham: number };

test('dokular ekran kartında sıkışık durur: görüntü aslından ayırt edilmez, bellek en az üçte birine iner', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', "CI Firefox'unda WebGL2 yok (yedek çizici sıkıştırmaz)");
  test.setTimeout(120_000);
  await page.goto('/?kadro=kukla');
  await expect
    .poll(() => page.evaluate(() => typeof (window as unknown as { __dokuSinav?: unknown }).__dokuSinav))
    .toBe('function');
  const s = await page.evaluate(() =>
    (window as unknown as { __dokuSinav: (b: string, i: number) => Promise<Sinav> }).__dokuSinav(
      '/karakterler/pehlivan/',
      2,
    ),
  );
  expect(s.sikisik).toBe(true);
  // PSNR (dB): 40 ve üstü gözle ayırt edilmez
  expect(s.renk).toBeGreaterThan(40);
  expect(s.boyali).toBeGreaterThan(36);
  // aslı tam opak pikseller opak kalır: gövdeden sahne görünmez (dış hattın kenar bloklarında küçük pay)
  expect(s.opak).toBeGreaterThan(210);
  expect(s.bayt * 3).toBeLessThan(s.ham);
});
