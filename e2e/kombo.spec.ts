/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';

/** Dövüş özeti (window.__dovus). */
interface Ozet {
  x: [number, number];
  vurus: [number, number];
  temas: [number, number];
  kombo: [number, number];
  can: [number, number];
}

const ozet = (page: Page): Promise<Ozet> =>
  page.evaluate(() => (window as unknown as { __dovus: () => Ozet }).__dovus());

/** Oyun saatini kare kare ilerlet (60 Hz); koşul sağlanınca dur. */
async function until(page: Page, done: (o: Ozet) => boolean, max = 240): Promise<Ozet> {
  for (let k = 0; k < max; k++) {
    await page.clock.runFor(17);
    const o = await ozet(page);
    if (done(o)) return o;
  }
  throw new Error(`koşul gelmedi: ${JSON.stringify(await ozet(page))}`);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve();
  });
});

test('ANTRENMAN: imza kombo (U → I → J) ve ejder yumruğu kuklaya 4 vuruşluk kombo olur; avantaj gösterilir', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Saat durdurulur: yalnız runFor ilerletir. install() tek başına gerçek zamanı da akıtır; tuşlar arasındaki kare
  // sayısı değişir ve özel hareket komutu bazen pencereden kaçar (önceden ~3'te 1 düşüyordu).
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?kadro=kukla');
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.clock.runFor(300);
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await expect(page.getByTestId('ana-menu')).toBeVisible();
  for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  await page.keyboard.press('u');
  await page.clock.runFor(200);
  await expect(page.getByTestId('hud')).toBeVisible();

  // kuklaya yürü
  await page.keyboard.down('d');
  await until(page, (o) => o.x[1] - o.x[0] <= 80);
  await page.keyboard.up('d');
  await page.clock.runFor(34);

  // Kukla Üçlüsü: hafif yumruk → ağır yumruk → hafif tekme, sonra →↓↘ + yumruk (ejder yumruğu)
  const first = (await ozet(page)).vurus[0];
  await page.keyboard.press('u');
  let o = await until(page, (s) => s.temas[0] !== 0);
  const lp = o.vurus[0];
  await page.keyboard.press('i');
  o = await until(page, (s) => s.vurus[0] !== lp && s.temas[0] !== 0);
  const hp = o.vurus[0];
  await page.keyboard.press('j');
  o = await until(page, (s) => s.vurus[0] !== hp && s.temas[0] !== 0);
  // komut: → ↓ ↘ + U (donma sırasında)
  await page.keyboard.down('d');
  await page.clock.runFor(17);
  await page.keyboard.up('d');
  await page.keyboard.down('s');
  await page.clock.runFor(17);
  await page.keyboard.down('d');
  await page.clock.runFor(17);
  await page.keyboard.press('u');
  await page.keyboard.up('s');
  await page.keyboard.up('d');
  o = await until(page, (s) => s.kombo[1] >= 4);
  expect(first).toBe(-1);
  expect(o.kombo[1]).toBe(4);
  await expect(page.getByTestId('kombo-p1')).toContainText('4');
  // hafif yumruk tek başına: avantaj (+n) görünür
  await page.clock.runFor(2000);
  await page.keyboard.down('d');
  await until(page, (s) => s.x[1] - s.x[0] <= 80);
  await page.keyboard.up('d');
  await page.keyboard.press('u');
  await until(page, (s) => s.temas[0] !== 0);
  await page.clock.runFor(100);
  await expect(page.getByTestId('avantaj-p1')).toHaveText(/^[+−]\d+$/);
});
