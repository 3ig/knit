import { defineConfig } from 'vitest/config'

/**
 * Knit test projects:
 * - unit: fast, in-process (framework internals, CLI, your layers' `test/**`).
 * - e2e:  builds apps/web and drives the real server over HTTP (@nuxt/test-utils).
 * Run with `pnpm manage test` (or `pnpm test`); filter with `--project unit`.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['packages/*/test/unit/**/*.test.ts', 'layers/*/test/**/*.test.ts', 'apps/*/test/unit/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'e2e',
          environment: 'node',
          include: ['packages/*/test/e2e/**/*.test.ts', 'apps/*/test/e2e/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 300_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
