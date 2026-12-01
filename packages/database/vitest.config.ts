import { defineConfig } from 'vitest/config';

// Pure unit tests (no database).
export default defineConfig({ test: { include: ['test/**/*.test.ts'], exclude: ['test/**/*.db.test.ts'] } });
