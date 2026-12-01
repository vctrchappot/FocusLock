import { defineConfig } from 'vitest/config';

// Integration tests against a real Supabase database (`pnpm db:start`). Each test runs in a
// transaction that is rolled back, so the database stays clean.
export default defineConfig({ test: { include: ['test/**/*.db.test.ts'], testTimeout: 20_000, fileParallelism: false } });
