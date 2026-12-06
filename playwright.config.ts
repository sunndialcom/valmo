import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  use: {
    browserName: 'chromium',
    headless: false,
    viewport: { width: 1440, height: 1000 },
    trace: 'on-first-retry',
  },
});
