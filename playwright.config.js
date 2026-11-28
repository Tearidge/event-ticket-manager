import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', fullyParallel: false, workers: 1,
  timeout: 45000,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3002', trace: 'retain-on-failure', screenshot: 'only-on-failure', launchOptions: { channel: 'chrome' } },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
  webServer: { command: 'node scripts/e2e-server.js', url: 'http://localhost:3002/api/health', reuseExistingServer: false, timeout: 30000 },
});
