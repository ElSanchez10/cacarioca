import { defineConfig, devices } from '@playwright/test';

const PUERTO = 3_100;

export default defineConfig({
  testDir: './navegador',
  timeout: 120_000,
  forbidOnly: !!process.env['CI'],
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PUERTO}`,
    actionTimeout: 5_000,
  },
  webServer: {
    command: 'node ../packages/server/dist/index.js',
    url: `http://localhost:${PUERTO}/health`,
    env: { PORT: String(PUERTO) },
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
