import { defineConfig, devices } from '@playwright/test';
import { reuse, SERVERS, WEB } from './stack.ts';

const ci = !!process.env.CI;

export default defineConfig({
  testDir: './specs',
  outputDir: '.results',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 2 : 3,
  reporter: [['list'], ['html', { outputFolder: '.report', open: 'never' }], ['json', { outputFile: '.results/results.json' }]],
  use: { baseURL: WEB, locale: 'en-IN', timezoneId: 'Asia/Kolkata', actionTimeout: 15_000, navigationTimeout: 30_000, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 850 } }, testIgnore: /mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile/ },
  ],
  webServer: reuse ? undefined : SERVERS,
});
