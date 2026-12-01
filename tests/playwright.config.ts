import { defineConfig } from '@playwright/test';

// One GUI app at a time; each test launches its own isolated instance.
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  fullyParallel: false,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  retries: 0,
});
