/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

/** Videodan ekle: yeşil fonlu deneme videosu (tools/video-ornek) → çekimler → hareket → düzenleyici ve Dene. */

const KEY = 'e2e-deneme-anahtari';
const ornek = (name: string): string => new URL(`./ornek/${name}`, import.meta.url).pathname;

// WebGL2 CI Firefox'unda yok; H.264/VP9 çözme de tarayıcıya göre değişir: hat Chromium'da sınanır
test.skip(({ browserName }) => browserName !== 'chromium', 'video hattı ekran kartı ister');

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

type Hook = { cekim: number; acilan: number; islenen: number; hazir: number; adimlar: number };
const hook = (page: Page): Promise<Hook> =>
  page.evaluate(() => (window as unknown as { __studyoVideo: () => Hook }).__studyoVideo());

async function openVideoTab(page: Page): Promise<void> {
  await page.goto('/studyo');
  const key = page.getByLabel('Yönetici anahtarı');
  const card = page.getByTestId('kart-pehlivan');
  await expect(key.or(card)).toBeVisible();
  if (await key.isVisible()) {
    await key.fill(KEY);
    await page.getByRole('button', { name: 'GİR' }).click();
  }
  await card.getByRole('button', { name: 'DÜZENLE' }).click();
  await page.getByRole('tab', { name: 'VİDEODAN EKLE' }).click();
  await expect(page.getByTestId('birak')).toBeVisible();
}
const pick = async (page: Page, shot: number, move: string): Promise<void> => {
  await page.getByTestId(`cekim-${shot}`).getByRole('button').click();
  await page.getByTestId('secici').getByRole('button', { name: move, exact: true }).click();
};
const add = (page: Page) => page.getByRole('button', { name: /HAREKETLERE EKLE/ });
const moveDot = (page: Page, name: string) =>
  page.getByTestId('hareketler').getByRole('button', { name, exact: true }).locator('.st-nokta');

test('video sürüklenir, çekim Hafif Tekme olur, düzenleyicide ve Dene’de çizilir; geri al ve yenileme', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openVideoTab(page);
  await expect(add(page)).toBeDisabled();
  // gerçek sürükle-bırak olayı
  const data = await page.evaluateHandle(
    (b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'tekme.mp4', { type: 'video/mp4' }));
      return dt;
    },
    readFileSync(ornek('kisa.mp4')).toString('base64'),
  );
  await page.dispatchEvent('body', 'drop', { dataTransfer: data });
  await expect(page.getByTestId('cekim-2')).toBeVisible({ timeout: 90_000 });
  expect((await hook(page)).cekim).toBe(2);
  // Pehlivan'ın Bekle çizimi var: duruş çekimi kendiliğinden onun yerine konmaz, seçim Emir'in
  await expect(page.getByTestId('cekim-1')).toContainText('ATANMADI');
  await expect(page.getByTestId('cekim-2')).toContainText('ATANMADI');
  await pick(page, 2, 'Hafif Tekme');
  await expect(page.getByTestId('cekim-2')).toContainText('YENİ ÇİZİM', { timeout: 60_000 });
  await expect(page.getByTestId('kv-vurus')).toBeVisible();
  // Hafif Tekme 5 + 3 + 9 kare: en çok 5 + 1 + 9 adım
  expect((await hook(page)).adimlar).toBe(15);
  await expect(add(page)).toHaveText('HAREKETLERE EKLE (1)');
  await add(page).click();

  await expect(page.getByTestId('hareketler')).toBeVisible({ timeout: 60_000 });
  await expect(moveDot(page, 'Hafif Tekme')).toHaveClass(/st-nokta--ok/);
  await expect(page.getByRole('heading', { name: 'Hafif Tekme' })).toBeVisible();
  await expect(page.getByTestId('zaman').locator('.st-hucre')).toHaveCount(15);
  await expect(page.getByTestId('yer-tutucu')).toBeHidden();
  // tek geri alma adımı; yinelenince yine çizimli
  await page.keyboard.press('Control+z');
  await expect(moveDot(page, 'Hafif Tekme')).toHaveClass(/st-nokta--yt/);
  await page.keyboard.press('Control+Shift+z');
  await expect(moveDot(page, 'Hafif Tekme')).toHaveClass(/st-nokta--ok/);
  await expect(page.getByTestId('kayit')).toContainText('Kaydedildi');

  // yenilenince taslak kendi sayfasıyla açılır (küçük resimler tarayıcıdaki kopyadan)
  await page.reload();
  await expect(page.getByTestId('kart-pehlivan')).toContainText('12 / 36 hazır');
  await page.getByTestId('kart-pehlivan').getByRole('button', { name: 'DÜZENLE' }).click();
  await page.getByTestId('hareketler').getByRole('button', { name: 'Hafif Tekme', exact: true }).click();
  await expect(page.getByTestId('zaman').locator('.st-hucre .st-kare').first()).toHaveAttribute('style', /blob:/);

  // dışa aktarma artık çizimleri de taşır
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'DIŞA AKTAR' }).click(),
  ]);
  expect(dl.suggestedFilename()).toBe('pehlivan.zip');

  // Dene: gerçek dövüşte yeni çizim
  await page.getByRole('button', { name: 'DENE', exact: true }).click();
  await expect(page.getByTestId('dene-panel')).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('KeyJ');
    const drawn = await page.evaluate(
      () => (window as unknown as { __dovus: () => { gorsel: [string, string] } }).__dovus().gorsel[0],
    );
    expect(drawn).toBe('saldiri_1');
  }).toPass({ timeout: 60_000 });
});

test('hatalı dosyalar nedenini söyler; ötekiler yine açılır', async ({ page }) => {
  test.setTimeout(120_000);
  await openVideoTab(page);
  await page
    .getByLabel('Video seç')
    .setInputFiles([ornek('bozuk.mp4'), ornek('yesilsiz.mp4'), ornek('cok-kisa.mp4'), ornek('kisa-hayalet.mp4')]);
  const errors = page.getByRole('alert');
  await expect(errors).toContainText(/bozuk\.mp4: Bu dosyada görüntü yok ya da dosya bozuk/, { timeout: 30_000 });
  await expect(errors).toContainText(/yesilsiz\.mp4: Yeşil fon bulunamadı/, { timeout: 60_000 });
  await expect(errors).toContainText(/cok-kisa\.mp4: Video çok kısa/, { timeout: 60_000 });
  await expect(page.getByTestId('cekim-1')).toBeVisible({ timeout: 90_000 });
  // yapay zekânın eklediği ikinci figür kendiliğinden silinir
  await expect(page.getByLabel('İşleme ayarları')).toContainText('2. FİGÜR SİLİNDİ');
});

test('klavye: ok tuşları çekimi, Enter hareketi seçer, Esc geri döner; yön çevrilir', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideoTab(page);
  await page.getByLabel('Video seç').setInputFiles(ornek('kisa.mp4'));
  await expect(page.getByTestId('cekim-2')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('cekim-1')).toHaveClass(/is-on/);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('cekim-2')).toHaveClass(/is-on/);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('secici')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('secici')).toHaveCount(0);
  await expect(page.getByTestId('birak')).toBeVisible();
  await pick(page, 2, 'Ağır Tekme');
  await expect(page.getByTestId('cekim-2')).toContainText('YERİNE KOYAR', { timeout: 60_000 });
  // yön çevrilince uç öteki tarafta aranır: vuruş karesi yeniden önerilir ve çekim yeniden işlenir
  const hit = page.getByTestId('kv-vurus').getByRole('textbox');
  const straight = await hit.inputValue();
  await page.getByRole('button', { name: 'SAĞA BAKIYOR' }).click();
  await expect(page.getByTestId('cekim-2')).toContainText('İŞLENİYOR');
  await expect(page.getByRole('button', { name: 'SOLA BAKIYOR · ÇEVRİLDİ' })).toBeVisible();
  await expect(page.getByTestId('cekim-2')).toContainText('YERİNE KOYAR', { timeout: 60_000 });
  await expect(hit).not.toHaveValue(straight);
  // aynı hareket iki çekime verilemez: sonuncuda kalır
  await pick(page, 1, 'Ağır Tekme');
  await expect(page.getByTestId('cekim-2')).toContainText('ATANMADI');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hareketler')).toBeVisible();
});

test('yeni karakter: ad ve videoyla açılır, Bekle olmadan eklenmez, dövüşür, iki tıkla silinir', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/studyo');
  await page.getByLabel('Yönetici anahtarı').fill(KEY);
  await page.getByRole('button', { name: 'GİR' }).click();
  await page.getByLabel('Yeni karakterin adı').fill('Ayşe');
  await page.getByLabel('Yeni karakterin videoları').setInputFiles(ornek('kisa.mp4'));
  await expect(page.getByRole('heading', { name: 'AYŞE' })).toBeVisible();
  await expect(page.getByTestId('cekim-2')).toBeVisible({ timeout: 90_000 });
  // duruş kendini belli eder: boş olan Bekle'ye hazır gelir
  await expect(page.getByTestId('cekim-1')).toContainText('Bekle');
  // boy yalnız ilk eklemede seçilir
  await page.getByTestId('kv-boy').getByRole('textbox').fill('80');
  await page.getByTestId('kv-boy').getByRole('textbox').press('Enter');
  await pick(page, 1, 'BOŞ BIRAK');
  await pick(page, 2, 'Ağır Tekme');
  await expect(page.getByTestId('neden')).toHaveText('Yeni karakterin önce Bekle hareketi olmalı.');
  await expect(add(page)).toBeDisabled();
  await pick(page, 1, 'Bekle');
  await expect(add(page)).toBeEnabled({ timeout: 90_000 });
  await add(page).click();
  await expect(page.getByTestId('hareketler')).toContainText('2 hazır', { timeout: 60_000 });

  // kart: kendi çizimiyle; yenilenince de durur
  await page.getByRole('button', { name: '‹ KARAKTERLER' }).click();
  const card = page.getByTestId('kart-ayse');
  await expect(card).toContainText('YENİ · BU TARAYICIDA');
  await page.reload();
  await expect(card.getByRole('img', { name: 'AYŞE bekleme duruşu' })).toBeVisible();
  await expect(card).toContainText('2 / 36 hazır');
  await card.getByRole('button', { name: 'DENE' }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window as unknown as { __dovus?: () => { kadro: string[]; gorsel: string[] } }).__dovus?.().kadro[0] ?? '',
        ),
      { timeout: 30_000 },
    )
    .toBe('ayse');
  await page.getByRole('button', { name: "STÜDYO'YA DÖN" }).click();

  // sonraki eklemede boy sorulmaz (ilkine uyar); silme iki tık
  await card.getByRole('button', { name: 'DÜZENLE' }).click();
  await page.getByRole('button', { name: 'KARAKTERİ SİL' }).click();
  await page.getByRole('button', { name: 'EMİN MİSİN? SİL' }).click();
  await expect(page.getByTestId('kart-pehlivan')).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('kart-kukla')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('kuklayı kopyala: çizimsiz yeni karakter kutuyla açılır ve düzenlenir', async ({ page }) => {
  await page.goto('/studyo');
  await page.getByLabel('Yönetici anahtarı').fill(KEY);
  await page.getByRole('button', { name: 'GİR' }).click();
  await page.getByRole('button', { name: 'KOPYALA → YENİ' }).click();
  await expect(page.getByRole('heading', { name: 'YENİ KARAKTER', exact: true })).toBeVisible();
  await expect(page.getByTestId('hareketler')).toContainText('0 hazır');
  await expect(page.getByTestId('yer-tutucu')).toContainText('«kutu»');
});

test('ikinci video okunurken birincinin ayarı değişse de ikisinin çekimleri de gelir', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideoTab(page);
  await page.getByLabel('Video seç').setInputFiles([ornek('kisa.mp4'), ornek('kisa-hayalet.mp4')]);
  await expect(page.getByTestId('cekim-2')).toBeVisible({ timeout: 90_000 });
  // ikinci video işçide okunurken seçim ve ardından ayar değişikliği (süren iş kesilir)
  await pick(page, 2, 'Ağır Tekme');
  await page.getByRole('button', { name: 'Dış hat (px) artır' }).click();
  await expect(page.getByTestId('cekim-3')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('cekim-2')).toContainText('YERİNE KOYAR', { timeout: 90_000 });
});
