import {defineConfig, devices} from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 60_000,
  use: {baseURL: 'http://localhost:3001', trace: 'retain-on-failure', ...devices['Desktop Chrome'], channel: 'chrome'},
  webServer: {command: 'npm run dev', url: 'http://localhost:3001', reuseExistingServer: true, timeout: 90_000},
});
