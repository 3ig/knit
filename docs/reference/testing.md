# Testing

Test databases, factories and the HTTP test client. For concepts and examples, read the [guide](../testing.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/testing`

### createTestClient

Creates an HTTP client with a cookie jar for end-to-end tests. Requests send JSON, a same-origin
`Origin` header (so the CSRF guard accepts them) and don't follow redirects.

```ts
function createTestClient(baseURL: string, options: TestClientOptions = {}): TestClient;
```

`import { createTestClient } from '@knit-framework/core/testing'`

| Parameter | Type | Description |
| --- | --- | --- |
| `baseURL` | `string` | URL of a running Knit server, e.g. `url('/')` from `@nuxt/test-utils/e2e`. |
| `options` | `TestClientOptions` | `token`: an API token to send with every request; `headers`: extra headers. |

**Example**

```ts
const client = createTestClient(url('/'))
await client.signIn('admin@example.com', 'correct-horse-battery')
const res = await client.post('/api/r/comments', { postId: 1, body: 'Nice!' })
expect(res.status).toBe(201)
await client.signOut()

// As a script would call the API, with an API token
const script = createTestClient(url('/'), { token })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/client.ts#L122)

### createTestDatabase

Opens a fresh database and applies the project's migrations: an in-memory PGlite, or, when
`KNIT_TEST_DATABASE_URL` is set (`postgres://user:password@localhost:5432/postgres`), a new
database on that server, dropped by `close()`. Use the second in CI to run the same tests on the
Postgres you deploy to. Run `pnpm manage makemigrations` after a schema change before testing it.

```ts
async function createTestDatabase<TSchema extends Record<string, unknown>>(options: CreateTestDatabaseOptions<TSchema>): Promise<TestDatabase<TSchema>>;
```

`import { createTestDatabase } from '@knit-framework/core/testing'`

**Example**

```ts
const schema = { ...coreSchema, ...blogSchema }
let t: TestDatabase<typeof schema>
beforeAll(async () => { t = await createTestDatabase({ schema }) })
beforeEach(() => t.reset())
afterAll(() => t.close())
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/database.ts#L77)

### CreateTestDatabaseOptions

Options for `createTestDatabase()`.

```ts
interface CreateTestDatabaseOptions<TSchema extends Record<string, unknown>> {
    schema: TSchema;
    migrationsDir?: string;
    cwd?: string;
}
```

`import { CreateTestDatabaseOptions } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `schema` | `TSchema` |  | Merged schema (tables + relations), e.g. `{ ...coreSchema, ...blogSchema }`. |
| `migrationsDir?` | `string` |  | Migrations folder. Defaults to the project app's migrations (from package.json `knit`). |
| `cwd?` | `string` |  | Directory to resolve project settings from. Defaults to `process.cwd()`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/database.ts#L26)

### defineFactory

Defines a factory that builds and inserts rows of `table`, typed against it. Inserts go
straight to the database (no model validation or signals).

```ts
function defineFactory<T extends PgTable>(table: T, defaults: (sequence: number) => T['$inferInsert']): Factory<T>;
```

`import { defineFactory } from '@knit-framework/core/testing'`

| Parameter | Type | Description |
| --- | --- | --- |
| `table` | `T` | The Drizzle table. |
| `defaults` | `(sequence: number) => T["$inferInsert"]` | Returns default values; `sequence` counts up from 1 on every build, for unique values. |

**Example**

```ts
const posts = defineFactory(blogSchema.post, n => ({ title: `Post ${n}`, slug: `post-${n}` }))

const draft = posts.build({ published: false })
const post = await posts.create(t.db, { published: true })
await posts.createMany(t.db, 3)
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/factory.ts#L41)

### Factory

A model factory returned by `defineFactory()`.

```ts
interface Factory<T extends PgTable> {
    build(overrides?: Partial<T['$inferInsert']>): T['$inferInsert'];
    create<S extends Record<string, unknown>>(db: AnyPgDatabase<S>, overrides?: Partial<T['$inferInsert']>): Promise<T['$inferSelect']>;
    createMany<S extends Record<string, unknown>>(db: AnyPgDatabase<S>, count: number, overrides?: Partial<T['$inferInsert']>): Promise<T['$inferSelect'][]>;
}
```

`import { Factory } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `build` | `(overrides?: Partial<T["$inferInsert"]>) => T["$inferInsert"]` |  | Builds an insert payload without touching the database. |
| `create` | `<S extends Record<string, unknown>>(db: AnyPgDatabase<S>, overrides?: Partial<T["$inferInsert"]>) => Promise<T["$inferSelect"]>` |  | Inserts one row and returns it. |
| `createMany` | `<S extends Record<string, unknown>>(db: AnyPgDatabase<S>, count: number, overrides?: Partial<T["$inferInsert"]>) => Promise<T["$inferSelect"][]>` |  | Inserts `count` rows and returns them. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/factory.ts#L14)

### testAppConfig

> **Experimental.** May change in a minor release; the changelog says when it does.

Nuxt config for `setup({ nuxtConfig })` from `@nuxt/test-utils/e2e` that overrides the app
config of the test server. The values win over every `app.config.ts`, the app's own included
(Nuxt's inline `appConfig` option ranks below them). Use it to open sign-up for a test of a site
that keeps it closed, so ordinary users can sign up there.

```ts
function testAppConfig(config: Record<string, unknown>): TestAppConfigNuxtConfig;
```

`import { testAppConfig } from '@knit-framework/core/testing'`

| Parameter | Type | Description |
| --- | --- | --- |
| `config` | `Record<string, unknown>` | Values merged over the app config, e.g. `{ knit: { accounts: { allowSignup: true } } }`. |

**Example**

```ts
await setup({
  rootDir: fileURLToPath(new URL('../..', import.meta.url)),
  server: true,
  nuxtConfig: testAppConfig({ knit: { accounts: { allowSignup: true } } }),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/app-config.ts#L30)

### TestAppConfigNuxtConfig

> **Experimental.** May change in a minor release; the changelog says when it does.

The `nuxtConfig` part that `testAppConfig()` returns, for `setup({ nuxtConfig })`.

```ts
interface TestAppConfigNuxtConfig {
    hooks: {
        'app:resolve': (app: {
            configs: string[];
        }) => void;
    };
}
```

`import { TestAppConfigNuxtConfig } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `hooks` | `{ 'app:resolve': (app: { configs: string[] }) => void }` |  | Puts the override first in the app's list of app config files. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/app-config.ts#L9)

### TestClient

HTTP client returned by `createTestClient()`. Paths are resolved against its base URL.

```ts
interface TestClient {
    get<T = unknown>(path: string): Promise<TestResponse<T>>;
    post<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>;
    patch<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>;
    put<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>;
    delete<T = unknown>(path: string, body?: unknown): Promise<TestResponse<T>>;
    signIn(email: string, password: string, options?: TestSignInOptions): Promise<void>;
    signOut(): Promise<void>;
    switchOrganization(organizationId: string | null): Promise<void>;
    readonly cookies: string;
}
```

`import { TestClient } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `get` | `<T = unknown>(path: string) => Promise<TestResponse<T>>` |  | Sends a GET request. |
| `post` | `<T = unknown>(path: string, body?: unknown) => Promise<TestResponse<T>>` |  | Sends a POST request with `body` as JSON. |
| `patch` | `<T = unknown>(path: string, body?: unknown) => Promise<TestResponse<T>>` |  | Sends a PATCH request with `body` as JSON. |
| `put` | `<T = unknown>(path: string, body?: unknown) => Promise<TestResponse<T>>` |  | Sends a PUT request with `body` as JSON. |
| `delete` | `<T = unknown>(path: string, body?: unknown) => Promise<TestResponse<T>>` |  | Sends a DELETE request, with `body` as JSON if given. |
| `signIn` | `(email: string, password: string, options?: TestSignInOptions) => Promise<void>` |  | Signs in through BetterAuth; subsequent requests carry the session cookie. For an account with two-factor authentication, pass `totp` (the secret or `otpauth://` URI the test got when enrolling; the current code is computed) or a `backupCode`. |
| `signOut` | `() => Promise<void>` |  | Signs out and clears the cookie jar. |
| `switchOrganization` | `(organizationId: string | null) => Promise<void>` |  | Makes `organizationId` the session's active organization (`null`: none), as the account menu's switcher does; policies then see it as `ctx.organization`. Needs organizations on (`NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED=true`) and a signed-in member of that organization. |
| `cookies` | `string` |  | Current cookie header (for debugging). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/client.ts#L19)

### TestClientOptions

Options for `createTestClient()`.

```ts
interface TestClientOptions {
    token?: string;
    headers?: Record<string, string>;
}
```

`import { TestClientOptions } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `token?` | `string` |  | An API token: every request carries `Authorization: Bearer <token>`. |
| `headers?` | `Record<string, string>` |  | Extra headers for every request (they replace the defaults of the same name, `origin` included). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/client.ts#L49)

### TestDatabase

A test database returned by `createTestDatabase()`.

```ts
interface TestDatabase<TSchema extends Record<string, unknown>> {
    db: KnitDatabase<TSchema>;
    reset(): Promise<void>;
    close(): Promise<void>;
}
```

`import { TestDatabase } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `db` | `KnitDatabase<TSchema>` |  | The Drizzle database, typed with the schema. |
| `reset` | `() => Promise<void>` |  | Truncates every table in `schema` (fast reset between tests). |
| `close` | `() => Promise<void>` |  | Closes the database; call it in `afterAll`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/database.ts#L16)

### TestResponse

A response from the test client. Errors are returned, not thrown.

```ts
interface TestResponse<T = unknown> {
    status: number;
    headers: Headers;
    data: T;
}
```

`import { TestResponse } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `status` | `number` |  | HTTP status code. |
| `headers` | `Headers` |  | Response headers. |
| `data` | `T` |  | The parsed JSON body, the raw text for other bodies, or `null` when empty. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/client.ts#L9)

### TestSignInOptions

Options for `TestClient.signIn()` when the account uses two-factor authentication.

```ts
interface TestSignInOptions {
    totp?: string;
    backupCode?: string;
}
```

`import { TestSignInOptions } from '@knit-framework/core/testing'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `totp?` | `string` |  | The authenticator secret (base32) or the `otpauth://` URI from enrolment; the client computes the current code. |
| `backupCode?` | `string` |  | One of the backup codes from enrolment, instead of `totp`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/client.ts#L57)

### totpCode

The current 6-digit authenticator code (RFC 6238: HMAC-SHA1, 30-second steps) for a two-factor
secret, as an authenticator app would show it.

```ts
function totpCode(secret: string, time: number = Date.now()): string;
```

`import { totpCode } from '@knit-framework/core/testing'`

| Parameter | Type | Description |
| --- | --- | --- |
| `secret` | `string` | The base32 secret, or the `otpauth://` URI returned when enabling two-factor authentication. |
| `time` | `number` | The moment to compute the code for, in milliseconds. Default: now. |

**Example**

```ts
const { data } = await client.post<{ totpURI: string }>('/api/auth/two-factor/enable', { password })
await client.post('/api/auth/two-factor/verify-totp', { code: totpCode(data.totpURI) })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/testing/client.ts#L95)

## See also

- [API reference](index.md)
