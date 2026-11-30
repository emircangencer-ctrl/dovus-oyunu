import { defineConfig, devices } from '@playwright/test';

// Yerelde indirme yapılamayan ortamlarda hazır bir Chromium kullanmak için (CI'da boş kalır).
const chromiumPath = process.env.PW_CHROMIUM_PATH;
// Verilirse testler yayındaki adrese karşı çalışır ve yerel sunucu açılmaz (duman testi).
const remoteUrl = process.env.E2E_BASE_URL;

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
      use: {
        ...devices['Desktop Chrome'],
        // ekran kartı olmayan makinelerde (CI) WebGL yazılımla çalışsın
        launchOptions: {
          ...(chromiumPath ? { executablePath: chromiumPath } : {}),
          args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: remoteUrl
    ? undefined
    : {
        command: 'pnpm exec wrangler dev --port 8787',
        url: 'http://localhost:8787/api/health',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
