import { defineConfig, devices } from '@playwright/test';

const port = process.env.FIT_PREVIEW_PORT || '4173';
const url = 'http://127.0.0.1:' + port + '/Fit/';
const cloud = process.env.FIT_CLOUD_E2E === '1';

export default defineConfig({
  testDir: './e2e',
  testIgnore: cloud ? [] : ['**/cloud.spec.ts'],
  testMatch: cloud ? '**/cloud.spec.ts' : undefined,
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
    command: (cloud ? 'npm run dev' : 'npm run preview') + ' -- --host 127.0.0.1 --port ' + port + ' --strictPort --bypass-lock',
    env: cloud ? { VITE_FIT_SUPABASE_URL: 'https://synthetic-fit.supabase.co', VITE_FIT_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic' } : {},
    url,
    reuseExistingServer: !process.env.CI,
  },
});
