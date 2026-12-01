# Testing

Test databases, factories, the HTTP test client, and running the suite.

`pnpm test` runs everything; `pnpm manage test --unit` skips the e2e build. Filter like Vitest: `pnpm manage test blog -t "published"`.

You rarely start from an empty file: `pnpm manage startapp <app>` writes `layers/<app>/test/<app>.test.ts`, `pnpm manage generate test <app> <name> --table <export>` adds one for another model, and a project created with `pnpm create knit` has an end-to-end smoke test in `apps/web/test/e2e/smoke.test.ts`. A project with no tests yet still passes (`passWithNoTests` in `vitest.config.ts`).

The helpers come from `@knit-framework/core/testing`:

| Helper | What it does |
| --- | --- |
| `createTestDatabase({ schema })` | A fresh in-memory PGlite with your migrations applied. `reset()` truncates; `close()` disposes |
| `defineFactory(table, n => defaults)` | Builds rows with defaults: `build()`, `create(db)`, `createMany(db, n)`, all typed against the table |
| `createTestClient(baseURL)` | An HTTP client: `get/post/patch/delete` with a cookie jar, plus `signIn(email, password)` |
| `setup({ rootDir })` from `@nuxt/test-utils/e2e` | Builds and boots the real app for end-to-end tests |

Put app tests in `layers/<app>/test/*.test.ts`. They are picked up automatically (see [`layers/example-blog/test/blog.test.ts`](../layers/example-blog/test/blog.test.ts)). A test database applies the project's migrations, so run `pnpm manage makemigrations` after a schema change before testing it:

```ts
import * as coreSchema from '@knit-framework/core/schema'
import { createTestDatabase, defineFactory, type TestDatabase } from '@knit-framework/core/testing'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import * as blogSchema from '../server/database/schema'

const schema = { ...coreSchema, ...blogSchema }
const posts = defineFactory(blogSchema.post, n => ({ title: `Post ${n}`, slug: `post-${n}` }))

let t: TestDatabase<typeof schema>
beforeAll(async () => { t = await createTestDatabase({ schema }) })
beforeEach(() => t.reset())
afterAll(() => t.close())

it('creates posts', async () => {
  await posts.createMany(t.db, 3, { published: true })
  expect(await t.db.$count(blogSchema.post)).toBe(3)
})
```

For end-to-end tests over HTTP, set `NUXT_KNIT_DATA_DIR=memory://` and `NUXT_KNIT_AUTO_MIGRATE=always` (plus `NUXT_KNIT_ALLOW_SETUP=always` to create the first admin through the setup API) before `setup()`. The generated `apps/web/test/e2e/smoke.test.ts` is the smallest example; [`packages/core/test/e2e/admin.test.ts`](../packages/core/test/e2e/admin.test.ts) signs in and exercises the admin API. CI (`.github/workflows/ci.yml`, also generated for new projects) runs typecheck, `check`, `makemigrations --check`, the tests and a production build on every push and PR; new projects also run `pnpm lint`.

## See also

- [Models & data](models.md)
- [`manage` CLI](cli.md)
