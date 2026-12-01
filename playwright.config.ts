import { defineConfig, devices } from '@playwright/test';

// Yerelde indirme yapılamayan ortamlarda hazır bir Chromium kullanmak için (CI'da boş kalır).
const chromiumPath = process.env.PW_CHROMIUM_PATH;
// Verilirse testler yayındaki adrese karşı çalışır ve yerel sunucu açılmaz (duman testi).
const remoteUrl = process.env.E2E_BASE_URL;

/** CI'da ölçüm, iki tarayıcının bütün testlerinden sonra; yerelde yalnızca seçilen tarayıcıdan sonra. */
const afterAll = (own: string): string[] => (process.env.CI ? ['chromium', 'firefox'] : [own]);

const chromiumUse = {
  ...devices['Desktop Chrome'],
  // ekran kartı olmayan makinelerde (CI) WebGL yazılımla çalışsın
  launchOptions: {
    ...(chromiumPath ? { executablePath: chromiumPath } : {}),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: remoteUrl ?? 'http://localhost:8787',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      // ölçüm testleri (hız testi) ağır çizim testleriyle aynı anda koşmasın: aşağıda ayrı proje
      testIgnore: /hiz-testi/,
      use: chromiumUse,
    },
    { name: 'firefox', testIgnore: /hiz-testi/, use: { ...devices['Desktop Firefox'] } },
    // zamanlamaya duyarlı ölçüm testleri, ağır çizim testleri bittikten sonra (CI'da iki tarayıcınınki de)
    { name: 'olcum-chromium', testMatch: /hiz-testi/, dependencies: afterAll('chromium'), use: chromiumUse },
    {
      name: 'olcum-firefox',
      testMatch: /hiz-testi/,
      dependencies: afterAll('firefox'),
      use: { ...devices['Desktop Firefox'] },
    },
  ],
  webServer: remoteUrl
    ? undefined
    : {
        // Stüdyo girişi için yalnız deneme değeri (gerçek anahtar Cloudflare'da gizli değişken)
        command: 'pnpm exec wrangler dev --port 8787 --var STUDYO_ANAHTARI:e2e-deneme-anahtari',
        url: 'http://localhost:8787/api/health',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
