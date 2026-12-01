# KNIT_E2011: No test configuration

`pnpm manage test` (or `pnpm test`) found no `vitest.config.ts` at the project root.

## What you see

```text
No vitest.config.ts at the project root. See docs/testing.md.
```

## Why

`pnpm manage test` runs Vitest from the project root with the `unit` and `e2e` projects that `vitest.config.ts` defines (`--unit` and `--e2e` select one). Projects created with `pnpm create knit` have this file. It is missing when it was deleted or renamed (for example to `vitest.config.mts`), or when the project was set up by hand.

## How to fix it

Add a `vitest.config.ts` at the repository root with the two projects:

```ts [vitest.config.ts]
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['layers/*/test/**/*.test.ts', 'apps/*/test/unit/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'e2e',
          environment: 'node',
          include: ['apps/*/test/e2e/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 300_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
```

Then run the tests:

```bash
pnpm manage test --unit
```

## See also

- [Testing](../testing.md)
- [`manage` CLI: tests](../cli.md#tasks-cache-tests)
- [All error codes](index.md)
