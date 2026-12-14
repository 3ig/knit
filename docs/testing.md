# Testing

Test databases, factories, the HTTP test client, and running the suite.

`pnpm test` runs everything; `pnpm manage test --unit` skips the e2e build. Filter like Vitest: `pnpm manage test blog -t "published"`.

You rarely start from an empty file: `pnpm manage startapp <app>` writes `layers/<app>/test/<app>.test.ts`, `pnpm manage generate test <app> <name> --table <export>` adds one for another model, and a project created with `pnpm create knit` has an end-to-end smoke test in `apps/web/test/e2e/smoke.test.ts`. A project with no tests yet still passes (`passWithNoTests` in `vitest.config.ts`).

The helpers come from `@knit-framework/core/testing`:

| Helper | What it does |
| --- | --- |
| `createTestDatabase({ schema })` | A fresh database with your migrations applied: an in-memory PGlite, or a new database on a Postgres server when `KNIT_TEST_DATABASE_URL` is set ([below](#the-same-tests-on-postgres)). `reset()` truncates; `close()` disposes |
| `defineFactory(table, n => defaults)` | Builds rows with defaults: `build()`, `create(db)`, `createMany(db, n)`, all typed against the table |
| `createTestClient(baseURL)` | An HTTP client: `get/post/patch/delete` with a cookie jar, plus `signIn(email, password)` (`signIn(email, password, { totp })` for accounts with two-factor authentication) and `switchOrganization(id)` ([organizations](organizations.md#testing)) |
| `totpCode(secret)` | The current authenticator code for a two-factor secret or `otpauth://` URI ([example](auth.md#testing)) |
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

## End-to-end tests

An end-to-end test builds the app, boots the production server and talks to it over HTTP. Put it in `apps/web/test/e2e/*.test.ts`; `pnpm test` and `pnpm manage test --e2e` run it. Set these before `setup()`:

| Variable | Why |
| --- | --- |
| `NUXT_KNIT_DATA_DIR=memory://` | A fresh in-memory database for each run |
| `NUXT_KNIT_AUTO_MIGRATE=always` | The server applies your migrations at startup |
| `NUXT_KNIT_ALLOW_SETUP=always` | Lets the test create the first admin through the setup API (`POST /api/_knit/setup`), which production otherwise refuses |
| `NUXT_BETTER_AUTH_SECRET` | Signs the session cookies; without it the server warns and uses an insecure development secret |

`createTestClient(url('/'))` keeps cookies, sends the server's own `Origin` (so the CSRF guard accepts its writes) and returns errors instead of throwing them. Make one client per user. `createTestClient(url('/'), { token })` calls the API as a script would, with an [API token](api-tokens.md#testing).

Writes are [rate limited](security.md#rate-limiting) to 120 a minute per caller. A suite that writes more than that from one user sets `NUXT_KNIT_RATE_LIMIT_ENABLED=false` before `setup()`; a test of your own limit sets `NUXT_KNIT_RATE_LIMIT_STORE=memory` to keep it out of the database. This test checks the permissions of the `shop-items` resource that `pnpm manage startapp shop` writes (public reads, writes need `shop.add_item`):

```ts
// apps/web/test/e2e/shop.test.ts
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createTestClient, type TestClient } from '@knit-framework/core/testing'
import { setup, url } from '@nuxt/test-utils/e2e'
import { beforeAll, describe, expect, it } from 'vitest'

Object.assign(process.env, {
  NUXT_KNIT_DATA_DIR: 'memory://',
  NUXT_KNIT_AUTO_MIGRATE: 'always',
  NUXT_KNIT_ALLOW_SETUP: 'always',
  NUXT_BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
})

await setup({ rootDir: fileURLToPath(new URL('../..', import.meta.url)), server: true, browser: false })

const ADMIN = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse-battery' }

describe('shop items API', () => {
  let admin: TestClient
  let user: TestClient
  let anon: TestClient

  // setup() starts the server in its own beforeAll, so create the clients in a hook too.
  beforeAll(async () => {
    admin = createTestClient(url('/'))
    user = createTestClient(url('/'))
    anon = createTestClient(url('/'))
    // The first admin (a superuser, so it holds every permission), then sign in.
    expect((await admin.post('/api/_knit/setup', ADMIN)).status).toBe(201)
    await admin.signIn(ADMIN.email, ADMIN.password)
    // An ordinary user: signing up also signs the client in.
    expect((await user.post('/api/auth/sign-up/email', { name: 'Bob', email: 'bob@example.com', password: 'bob-password-12' })).status).toBe(200)
  })

  it('lets a user with the permission create an item', async () => {
    const res = await admin.post<{ id: number, name: string }>('/api/r/shop-items', { name: 'Lamp' })
    expect(res.status).toBe(201)
    expect(res.data.name).toBe('Lamp')
  })

  it('lets anyone read', async () => {
    const res = await anon.get<{ total: number }>('/api/r/shop-items')
    expect(res.status).toBe(200)
    expect(res.data.total).toBe(1)
  })

  it('denies a signed-in user without the permission (403)', async () => {
    expect((await user.post('/api/r/shop-items', { name: 'Chair' })).status).toBe(403)
  })

  it('asks a signed-out visitor to sign in (401)', async () => {
    expect((await anon.post('/api/r/shop-items', { name: 'Chair' })).status).toBe(401)
  })
})
```

Signed out and denied is a 401; signed in and denied is a 403. The server runs once per file, so tests in a file share its data: order them, or give each its own rows. The generated `apps/web/test/e2e/smoke.test.ts` is the smallest example.

Signing up needs [sign-up](auth.md#sign-up) to be open (`knit.accounts.allowSignup: true`). If your site keeps it closed, open it for the test server only with `testAppConfig()`, which overrides the app config of that build:

```ts
import { testAppConfig } from '@knit-framework/core/testing'

await setup({
  rootDir: fileURLToPath(new URL('../..', import.meta.url)),
  server: true,
  browser: false,
  nuxtConfig: testAppConfig({ knit: { accounts: { allowSignup: true } } }),
})
```

CI (`.github/workflows/ci.yml`, also generated for new projects) runs typecheck, `check`, `makemigrations --check`, the tests and a production build on every push and PR; new projects also run `pnpm lint`.

## The same tests on Postgres

Tests use in-memory PGlite, which is Postgres compiled to WebAssembly: fast, and nothing to install. Before a
release it is worth running them once on the server you deploy to. Set `KNIT_TEST_DATABASE_URL` to any
database on that server and every `createTestDatabase()` creates a database of its own there
(`knit_test_<pid>_<random>`), migrates it, and drops it in `close()`. The database the URL names is only
used to connect; nothing is written to it. The user needs the `CREATEDB` right.

```bash
KNIT_TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test
```

In GitHub Actions, add a `postgres` service to the job and the same variable; Knit's own CI does this
(`.github/workflows/ci.yml`, the `postgres` job). End-to-end tests that boot the server still use what
their `NUXT_KNIT_DATA_DIR` / `DATABASE_URL` say.

## See also

- [Models & data](models.md)
- [Auth & permissions](auth.md)
- [Background tasks: test a task](tasks.md#test-a-task)
- [`manage` CLI](cli.md)
