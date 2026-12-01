import { defineConfig } from '@playwright/test';

// The management platform against the real local Supabase stack (`pnpm db:start && pnpm setup:local`).
// Includes the assignment flow in Electron. Requires a production web build: `pnpm --filter @focuslock/web build`.
export default defineConfig({
  testDir: './e2e-web',
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:3000', locale: 'de-DE' },
  webServer: {
    command: 'pnpm --filter @focuslock/web start',
    env: { FOCUSLOCK_ALLOW_LOCAL_HOST_CHECK: '1' },
    url: 'http://127.0.0.1:3000/login',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
