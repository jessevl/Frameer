/**
 * @file vitest.config.ts
 * @description Frameer's component tests (`src/**\/*.test.{ts,tsx}`) in jsdom.
 * Frameer has its own dev tools (vitest, jsdom, Testing Library, axe-core, pinned to the apps' versions), so `npm test`,
 * `npm run typecheck` and `npm run lint` work in a plain checkout (`go/`, the Go backend kit, is tested by `npm run check:go`); from an app, `npx vitest run --config frameer/vitest.config.ts`.
 */
import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  root: import.meta.dirname,
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: [...configDefaults.exclude, 'go/**'], // the Go backend kit has its own tests (npm run check:go)
    setupFiles: ['./src/test/setup.ts'],
  },
  resolve: {
    alias: { '@frameer': path.resolve(import.meta.dirname, './src') },
  },
});
