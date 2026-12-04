import { defineConfig, devices } from '@playwright/test';

const port = process.env.FIT_PREVIEW_PORT || '4173';
const url = 'http://127.0.0.1:' + port + '/Fit/';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  use: {
    baseURL: url,
    channel: process.env.FIT_BROWSER || undefined,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 980 } } },
    { name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port ' + port + ' --strictPort --bypass-lock',
    url,
    reuseExistingServer: !process.env.CI,
  },
});
