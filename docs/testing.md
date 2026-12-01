# Testing

Test databases, factories, the HTTP test client, and running the suite.

`pnpm test` runs everything; `pnpm manage test --unit` skips the e2e build. Filter like Vitest: `pnpm manage test blog -t "published"`.

| Django | Knit (`@knit-framework/core/testing`) |
| --- | --- |
| `TestCase` test database | `createTestDatabase({ schema })`: a fresh in-memory PGlite with your migrations applied. `reset()` truncates; `close()` disposes |
| model_bakery / factory_boy | `defineFactory(table, n => defaults)` → `build()`, `create(db)`, `createMany(db, n)`, all typed against the table |
| `django.test.Client` + `force_login` | `createTestClient(baseURL)` → `get/post/patch/delete` with a cookie jar, plus `signIn(email, password)` |
| `LiveServerTestCase` | `@nuxt/test-utils/e2e` `setup({ rootDir })` builds and boots the real app |

Put app tests in `layers/<app>/test/*.test.ts`. They are picked up automatically (see [`layers/example-blog/test/blog.test.ts`](../layers/example-blog/test/blog.test.ts)):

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

For end-to-end tests over HTTP, set `NUXT_FRAMEWORK_DATA_DIR=memory://`, `NUXT_FRAMEWORK_AUTO_MIGRATE=always` and `NUXT_FRAMEWORK_ALLOW_SETUP=always` before `setup()`. [`packages/core/test/e2e/admin.test.ts`](../packages/core/test/e2e/admin.test.ts) shows this. CI (`.github/workflows/ci.yml`) runs typecheck, `check`, the tests and a production build on every push and PR.

## See also

- [Models & data](models.md)
- [`manage` CLI](cli.md)
