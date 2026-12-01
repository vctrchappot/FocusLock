import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Main and preload bundles are fully self-contained (workspace packages are TypeScript sources,
// and sandboxed preloads cannot require node_modules). Only `electron` and Node built-ins stay external.
const bundledCommonJs = {
  externalizeDeps: false,
  rolldownOptions: { output: { format: 'cjs' as const, entryFileNames: '[name].cjs' } },
};

export default defineConfig({
  main: {
    build: {
      ...bundledCommonJs,
      rolldownOptions: {
        ...bundledCommonJs.rolldownOptions,
        input: { index: resolve(__dirname, 'src/main/index.ts') },
      },
    },
  },
  preload: {
    build: {
      ...bundledCommonJs,
      // Sandboxed preloads cannot require sibling files: every entry must be a standalone bundle.
      isolatedEntries: true,
      rolldownOptions: {
        ...bundledCommonJs.rolldownOptions,
        input: {
          shell: resolve(__dirname, 'src/preload/shell.ts'),
          site: resolve(__dirname, 'src/preload/site.ts'),
        },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    build: {
      rolldownOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html') } },
    },
  },
});
