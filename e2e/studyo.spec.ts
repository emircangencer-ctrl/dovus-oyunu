/// <reference lib="dom" />
import { expect, type Page, test } from '@playwright/test';

/** Karakter Stüdyosu: yönetici girişi, karakter kartları, hareket düzenleyici. */

const KEY = 'e2e-deneme-anahtari';

// sayfada yakalanmamış hata olmasın (dövüş döngüsündeki bir hata oyunu sessizce durdurur)
const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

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

// ---------- Dene: taslak karakter gerçek dövüşte ----------

type DeneHook = { son: string; kare: number; hiz: string; kombo: string | null };
const dene = (page: Page): Promise<DeneHook> =>
  page.evaluate(() => (window as unknown as { __studyoDene: () => DeneHook }).__studyoDene());

async function openDene(page: Page): Promise<void> {
  await page.getByTestId('kart-pehlivan').getByRole('button', { name: 'DÜZENLE' }).click();
  await expect(page.getByTestId('hareketler')).toBeVisible();
  await page.getByRole('button', { name: 'DENE', exact: true }).click();
  // katılma yok: dövüş hemen başlar, panel açılır
  await expect(page.getByTestId('dene-panel')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __dovus?: () => { ekran: string } }).__dovus?.().ekran))
    .toBe('dovus');
}

test("Dene: son hareket panelde; ayar anında uygulanır, Stüdyo'ya dönünce düzenleyicide görünür ve geri alınır", async ({
  page,
}) => {
  await enter(page);
  await openDene(page);
  await page.keyboard.press('KeyU');
  await expect(page.getByTestId('dene-son')).toHaveText('Hafif Yumruk');
  await page.getByTestId('dene-panel').getByRole('button', { name: 'Başlangıç artır' }).click();
  const toast = page.getByTestId('dene-bildirim');
  await expect(toast).toContainText('Anında uygulandı: Hafif Yumruk başlangıcı');
  const [, from, to] = /(\d+) → (\d+)/.exec((await toast.textContent()) ?? '') ?? [];
  expect(Number(to)).toBe(Number(from) + 1);
  await page.getByRole('button', { name: "STÜDYO'YA DÖN" }).click();
  await expect(page.getByTestId('hareketler')).toBeVisible();
  await page.getByTestId('hareketler').getByRole('button', { name: 'Hafif Yumruk', exact: true }).click();
  await expect(value(page, 'startup')).toHaveValue(String(to));
  await page.keyboard.press('Control+z');
  await expect(value(page, 'startup')).toHaveValue(String(from));
});

test('Dene: ¼ hız dört kat yavaş; kare kare yalnız P ile ilerler', async ({ page }) => {
  await enter(page);
  await openDene(page);
  const panel = page.getByTestId('dene-panel');
  await panel.getByRole('button', { name: '¼' }).click();
  const a = (await dene(page)).kare;
  await page.waitForTimeout(1000);
  const b = (await dene(page)).kare;
  expect(b - a).toBeGreaterThanOrEqual(8);
  expect(b - a).toBeLessThanOrEqual(22);
  await panel.getByRole('button', { name: 'KARE KARE' }).click();
  const c = (await dene(page)).kare;
  await page.waitForTimeout(300);
  expect((await dene(page)).kare).toBe(c);
  await page.keyboard.press('KeyP');
  await expect.poll(async () => (await dene(page)).kare).toBe(c + 1);
  expect((await dene(page)).hiz).toBe('kare');
});

test('Dene: klavyeyle yapılan kombo kaydedilir, kombo olarak eklenir ve doğrulayıcı onu gerçek bulur', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await enter(page);
  await openDene(page);
  const panel = page.getByTestId('dene-panel');
  const add = panel.getByRole('button', { name: 'KOMBO OLARAK EKLE' });
  await expect(add).toBeDisabled();
  await panel.getByRole('button', { name: 'KARE KARE' }).click();
  // Kukla Üçlüsü (U, I, J) + Ejder Yumruğu (→ ↓ ↘+U): her adım bir öncekinin temasından sonraki karede
  const ok = await page.evaluate(async () => {
    const w = window as unknown as {
      __studyoDene: () => { kare: number };
      __dovus: () => { x: [number, number]; vurus: [number, number]; temas: [number, number] };
    };
    const key = (type: string, code: string): boolean => window.dispatchEvent(new KeyboardEvent(type, { code }));
    const tick = async (codes: string[]): Promise<void> => {
      for (const c of codes) key('keydown', c);
      const k0 = w.__studyoDene().kare;
      key('keydown', 'KeyP');
      key('keyup', 'KeyP');
      while (w.__studyoDene().kare === k0) await new Promise((r) => requestAnimationFrame(r));
      for (const c of codes) key('keyup', c);
    };
    for (let n = 0; n < 200 && w.__dovus().x[1] - w.__dovus().x[0] > 105; n++) await tick(['KeyD']);
    for (let n = 0; n < 10; n++) await tick([]);
    const plan: [string[][], number][] = [
      [[['KeyU']], 0],
      [[['KeyI']], 2],
      [[['KeyJ']], 1],
      [[['KeyD'], ['KeyS'], ['KeyS', 'KeyD', 'KeyU']], 13],
    ];
    for (const [frames, attack] of plan) {
      for (const f of frames) await tick(f);
      let n = 0;
      while (!(w.__dovus().vurus[0] === attack && w.__dovus().temas[0] !== 0) && n++ < 120) await tick([]);
      if (n >= 120) return `saldırı ${attack} değmedi`;
    }
    return 'ok';
  });
  expect(ok).toBe('ok');
  await panel.getByRole('button', { name: '1×' }).click();
  await expect(page.getByTestId('dene-kombo')).toContainText('4 vuruş', { timeout: 10_000 });
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.getByTestId('dene-bildirim')).toContainText('Kombo eklendi');
  await page.getByRole('button', { name: "STÜDYO'YA DÖN" }).click();
  await expect(page.getByTestId('dogrulayici')).toHaveText('4 / 4 kombo gerçek', { timeout: 30_000 });
  await page.getByRole('tab', { name: 'KOMUTLAR VE KOMBOLAR' }).click();
  const row = page.getByTestId('kombo-3');
  await expect(row.getByLabel('Kombo adı')).toHaveValue('Yeni kombo 4');
  await expect(row).toContainText('4 vuruş');
  await expect(row).toContainText('gerçek kombo', { timeout: 30_000 });
});

test("Dene: Esc menüsü Stüdyo'ya döner", async ({ page }) => {
  await enter(page);
  await openDene(page);
  await page.keyboard.press('Escape');
  const item = page.getByTestId('dovus-secenek').filter({ hasText: "STÜDYO'YA DÖN" });
  await expect(item).toBeVisible();
  await expect(page.getByTestId('dovus-secenek').filter({ hasText: 'ANA MENÜYE DÖN' })).toHaveCount(0);
  await item.click();
  await expect(page.getByTestId('hareketler')).toBeVisible();
});

// ---------- Komutlar ve kombolar ----------

async function openCommands(page: Page): Promise<void> {
  await page.getByTestId('kart-pehlivan').getByRole('button', { name: 'DÜZENLE' }).click();
  await expect(page.getByTestId('hareketler')).toBeVisible();
  await page.getByRole('tab', { name: 'KOMUTLAR VE KOMBOLAR' }).click();
  await expect(page.getByTestId('kombolar')).toBeVisible();
}

test('Komutlar: özel hareketin komutu değişince onu kullanan kombo kırmızı ve öneri gösterir; geri al düzeltir', async ({
  page,
}) => {
  await enter(page);
  await openCommands(page);
  const ates = page.getByTestId('ozel-1');
  await expect(ates.getByLabel('Özel hareket adı')).toHaveValue('Ateş Topu');
  await expect(ates.getByTestId('komut')).toHaveText('↓↘→');
  const cift = page.getByTestId('kombo-1');
  await expect(cift).toContainText('gerçek kombo', { timeout: 30_000 });
  await ates.getByRole('button', { name: 'Önceki komut' }).click();
  await expect(ates.getByTestId('komut')).toHaveText('↓↙←');
  await expect(cift).toContainText('kaçılabilir', { timeout: 30_000 });
  await expect(cift).toContainText('artık hiçbir özel harekete ait değil');
  await expect(page.getByTestId('kombo-0')).toContainText('gerçek kombo');
  await page.keyboard.press('Control+z');
  await expect(ates.getByTestId('komut')).toHaveText('↓↘→');
  await expect(cift).toContainText('gerçek kombo', { timeout: 30_000 });
  // sekme geri: hareket düzenleyici
  await page.getByRole('tab', { name: 'HAREKETLER' }).click();
  await expect(page.getByTestId('hareketler')).toBeVisible();
});

test('Komutlar: kombo adı değişir ve yenileyince kalır; kombo iki tıkla silinir', async ({ page }) => {
  await enter(page);
  await openCommands(page);
  const name = page.getByTestId('kombo-0').getByLabel('Kombo adı');
  await name.fill('Pehlivan açılışı');
  await name.press('Enter');
  await expect(page.getByTestId('kombo-0').getByLabel('Kombo adı')).toHaveValue('Pehlivan açılışı');
  await page.reload();
  await openCommands(page);
  await expect(page.getByTestId('kombo-0').getByLabel('Kombo adı')).toHaveValue('Pehlivan açılışı');
  const del = page.getByTestId('kombo-2').getByRole('button', { name: 'SİL' });
  await del.click();
  await expect(page.getByTestId('kombo-2').getByRole('button', { name: 'EMİN MİSİN?' })).toBeVisible();
  await expect(page.locator('[data-testid^="kombo-"]')).toHaveCount(3);
  await page.getByTestId('kombo-2').getByRole('button', { name: 'EMİN MİSİN?' }).click();
  await expect(page.locator('[data-testid^="kombo-"]')).toHaveCount(2);
});
