import {defineConfig, devices} from '@playwright/test';

// BASE_URL=https://its252-live-poll.vercel.app npm run test:e2e runs the same test against the live site.
const baseURL = process.env.BASE_URL ?? 'http://localhost:3001';

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 60_000,
  use: {baseURL, trace: 'retain-on-failure', ...devices['Desktop Chrome'], channel: 'chrome'},
  webServer: process.env.BASE_URL ? undefined
    : {command: 'npm run dev', url: baseURL, reuseExistingServer: true, timeout: 90_000},
});
