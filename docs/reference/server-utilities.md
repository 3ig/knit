# Server utilities

Functions available in every server file without an import: the database, auth checks, permissions, cache, storage, realtime and more. For concepts and examples, read the [guide](../architecture.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## admin

### assertAdminPermission

Throws 403 unless the current user may perform `action` on the model: the model's static
`permissions` config must allow it, and the user needs the matching model permission
(`<app>.<view|add|change|delete>_<model>`; superusers hold all). `create`/`update` are aliases
of `add`/`change`. The event defaults to the current request (`useEvent()`).

```ts
function assertAdminPermission(info: IntrospectedModel, action: 'view' | 'add' | 'change' | 'delete' | 'create' | 'update', event: H3Event = useEvent()): void;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/admin.ts#L64)

### useAdminDB

`useDB()` typed for admin helpers and action handlers.

```ts
function useAdminDB(): AdminDatabase;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/admin.ts#L126)

## auth

### getAuthAccess

The signed-in user's effective access; no access when signed out.

```ts
async function getAuthAccess(event: H3Event): Promise<AuthAccess>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L95)

### getAuthSession

Returns the current session (or `null`), cached per request. Includes `access` (permissions).

```ts
async function getAuthSession(event: H3Event): Promise<AuthSession | null>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L59)

### hasPerm

True if the user holds the permission. Pass a session (no query; uses `session.access`) or any user row.

```ts
async function hasPerm(target: PermissionTarget | null | undefined, perm: KnitPermissionInput): Promise<boolean>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
if (await hasPerm(session, 'blog.change_post')) { … }
```

**Example**

```ts
if (await hasPerm(session, 'blog.change_post')) { … }
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L186)

### hasPerms

True only if the user holds every permission.

```ts
async function hasPerms(target: PermissionTarget | null | undefined, perms: readonly KnitPermissionInput[]): Promise<boolean>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L193)

### requestOrganization

The request's active organization and the signed-in user's role in it, or `null`. Cached per
request (resolved together with the session).

```ts
async function requestOrganization(event: H3Event): Promise<ActorOrganization | null>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
const org = await requestOrganization(event)
if (!org) throw createError({ statusCode: 400, statusMessage: 'Choose an organization first' })
```

**Example**

```ts
const org = await requestOrganization(event)
if (!org) throw createError({ statusCode: 400, statusMessage: 'Choose an organization first' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L89)

### requireAdmin

Throws 401/403 unless the signed-in user is a superuser (role `admin`).

```ts
async function requireAdmin(event: H3Event): Promise<AuthSession>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L108)

### requireAdminAccess

Throws 401/403 unless the user may enter the admin: a superuser, or staff with any permission.
With `NUXT_KNIT_AUTH_TWO_FACTOR=staff`, also 403 (`KNIT_E1908`) until the user has set up
two-factor authentication. The admin guard runs it for every `/api/_admin` request.

```ts
async function requireAdminAccess(event: H3Event): Promise<AuthSession>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L131)

### requireAdminPermission

For admin-only endpoints: `requireAdminAccess` plus `requirePermission`.

```ts
async function requireAdminPermission(event: H3Event, perm: KnitPermissionInput | readonly KnitPermissionInput[]): Promise<AuthSession>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L171)

### requireAuth

Throws 401 unless a user is signed in.

```ts
async function requireAuth(event: H3Event): Promise<AuthSession>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L100)

### requirePermission

Throws 401/403 unless the signed-in user holds every given permission. Superusers always pass.
Model permissions autocomplete (`Knit.Permission`); custom permissions are accepted as strings.

```ts
async function requirePermission(event: H3Event, perm: KnitPermissionInput | readonly KnitPermissionInput[]): Promise<AuthSession>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

| Parameter | Type | Description |
| --- | --- | --- |
| `event` | `H3Event<globalThis.EventHandlerRequest>` | The request event. |
| `perm` | `KnitPermissionInput | readonly KnitPermissionInput[]` | One permission, or an array that must all be held. |

**Example**

```ts
// server/api/posts/[id]/publish.post.ts
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'blog.publish_post')
  const id = Number(getRouterParam(event, 'id'))
  return useModel(tables.post).update(id, { published: true, publishedAt: new Date() })
})
```

**Example**

```ts
// server/api/posts/[id]/publish.post.ts
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'blog.publish_post')
  const id = Number(getRouterParam(event, 'id'))
  return useModel(tables.post).update(id, { published: true, publishedAt: new Date() })
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L161)

### requireStaff

Throws 401/403 unless the user is staff or a superuser.

```ts
async function requireStaff(event: H3Event): Promise<AuthSession>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L120)

### requireSuperuser

Alias of `requireAdmin`.

```ts
function requireSuperuser(event: H3Event): Promise<AuthSession>
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L117)

### sessionOrganization

The organization a session acts in: its active organization and the user's role there, or
`null` (organizations off, none active, banned user, or no longer a member).

```ts
async function sessionOrganization(session: AuthSession | null): Promise<ActorOrganization | null>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L75)

### useServerAuth

Singleton BetterAuth instance bound to `useDB()`.

```ts
function useServerAuth(): ServerAuth;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/auth.ts#L16)

## cache

### cached

Memoises `fn` under `key` for `ttl` seconds (default `knit.cache.ttl`):
`const stats = await cached('blog:stats', () => computeStats(), { ttl: 60 })`.

```ts
function cached<T>(key: string, fn: () => T | Promise<T>, options?: CacheSetOptions): Promise<T>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/cache.ts#L50)

### mountKnitCache

Mounts the configured driver (`runtimeConfig.knit.cache`: memory | fs | redis) at Nitro's
`cache` storage, which Nitro's own `cachedFunction`/`defineCachedEventHandler` also use.

```ts
function mountKnitCache(): Promise<void>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/cache.ts#L9)

### useCache

The project's cache: `get`, `set(key, value, { ttl })`, `has`, `delete`, `clear`, `getOrSet`.

```ts
function useCache(): KnitCache;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/cache.ts#L26)

## config

### useKnitConfig

Knit's settings, checked and normalised once (shared/config-schema.ts): booleans are booleans,
lists are arrays, enums are one of their choices. `server/plugins/0.config.ts` stops the server
at startup when a setting is invalid, so every value here is usable.

```ts
function useKnitConfig(): KnitConfig;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
const config = useKnitConfig()

const siteUrl = config.knit.siteUrl || getRequestURL(event).origin
const usesQueue = config.knit.tasks.backend === 'database'
const from = config.mail.from
```

**Example**

```ts
const config = useKnitConfig()

const siteUrl = config.knit.siteUrl || getRequestURL(event).origin
const usesQueue = config.knit.tasks.backend === 'database'
const from = config.mail.from
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/config.ts#L18)

### useKnitConfigResult

The parsed settings together with every problem found (errors and warnings).

```ts
function useKnitConfigResult(): ParsedConfig;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/config.ts#L23)

## db

### closeDB

Flushes and closes the database. Called on Nitro shutdown so PGlite's data directory stays consistent.

```ts
async function closeDB(): Promise<void>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/db.ts#L24)

### useDB

The project-wide Drizzle instance, typed with every layer's merged schema.
Backed by PGlite (zero-config embedded Postgres) at `runtimeConfig.knit.dataDir`,
or by Postgres (node-postgres) when `DATABASE_URL=postgres://…` is set.

```ts
function useDB(): Knit.Database;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/db.ts#L11)

## endpoints

### defineEndpoint

A validated, permission-checked API route, with its schemas in the OpenAPI document.
Export it as the default of a file under a layer's `server/api/` (or `server/routes/`); the file
name sets the method and path as usual (`server/api/blog/word-count.post.ts` →
`POST /api/blog/word-count`), and the route is added to `<prefix>/openapi.json` with its
permission, input and response schemas.

In order, a request: checks `permission` (401 signed out, 403 otherwise), parses `params` and
`query` (400 with `data.issues`), reads and parses the JSON `body` (422 with `data.issues`, the
same shape as model validation), runs `handler`, then parses its result with `response`.

Throws `KNIT_E1504` when `permission` is missing. A result that `response` rejects is a 500 (`KNIT_E1506`).

```ts
function defineEndpoint(options: EndpointOptions): EndpointHandler
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

| Parameter | Type | Description |
| --- | --- | --- |
| `options` | `EndpointOptions<Body, Query, Params, Response, Result>` | Permission, schemas, OpenAPI text and the handler; see `EndpointOptions`. |

**Example**

```ts
// layers/blog/server/api/blog/posts/[id]/publish.post.ts
import { z } from 'zod'

export default defineEndpoint({
  summary: 'Publish a post',
  permission: 'blog.change_post',
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({ at: z.coerce.date().optional() }),
  response: z.object({ id: z.number(), publishedAt: z.date() }),
  handler: async ({ params, body, actor }) => {
    const post = await useModel(tables.post).as(actor).update(params.id, { published: true, publishedAt: body.at ?? new Date() })
    return { id: post.id, publishedAt: post.publishedAt! }
  },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/endpoints/define.ts#L89)

## feeds

### defineFeed

Serves an RSS 2.0 or Atom feed from a route file:
```ts
// server/routes/blog/feed.xml.ts (RSS) and server/routes/blog/atom.xml.ts (Atom)
export default defineFeed({ title: 'Blog', link: '/blog', items: async () => [...] })
```

```ts
function defineFeed(feed: FeedDefinition): EventHandler<EventHandlerRequest, Promise<string>>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/feeds.ts#L20)

## flash

### flash

Queues a one-time message for the user. It is stored in a
cookie and shown as a Nuxt UI toast on the next page load (or client navigation), then cleared:

```ts
flash(event, { type: 'success', title: 'Post published', description: post.title })
```

```ts
function flash(event: H3Event, message: FlashMessage): void;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/flash.ts#L12)

## logger

### useLogger

The app logger (LogLayer). `useLogger()` for app-wide messages, `useLogger('billing')` for a
scoped one (`[knit:billing] …`).

```ts
function useLogger(scope?: string): Logger;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/logger.ts#L8)

### useRequestLogger

The logger for this request: carries `requestId`, `method`, `path` and (once signed in)
`userId` on every line, so one request's logs can be followed end to end.

```ts
function useRequestLogger(event: H3Event): Logger;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/logger.ts#L16)

## models

### defineModelMeta

Declares model options. Call it once
per table, next to the table (e.g. at the bottom of the layer's `server/database/schema.ts`,
which both the server and the CLI load). Returns the meta for convenience.

```ts
function defineModelMeta<T extends PgTable>(table: T, meta: ModelMeta<T>): ModelMeta<T>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
defineModelMeta(post, {
  ordering: ['-createdAt'],
  perPage: 20,
  validators: { slug: [v => (v && !/^[a-z0-9-]+$/.test(v) ? 'Lowercase letters, digits and hyphens.' : undefined)] },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L50)

### DoesNotExistError

Thrown when no row matches.

```ts
class DoesNotExistError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string);
}
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L100)

### getModelMeta

The table's meta with defaults filled in.

```ts
function getModelMeta<T extends PgTable>(table: T): ResolvedModelMeta<T>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L86)

### MultipleObjectsReturnedError

Thrown when `get()` matches more than one row.

```ts
class MultipleObjectsReturnedError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string);
}
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L125)

### notDeletedWhere

The condition that keeps a read to the rows `mode` asks for: `deleted_at IS NULL` (the default),
`IS NOT NULL` for the trash, nothing for `include`. `undefined` for a model without soft delete,
so it can always be ANDed in.

```ts
function notDeletedWhere(table: PgTable, mode: DeletedMode = 'exclude'): SQL | undefined;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
const rows = await db.select().from(post).where(and(eq(post.published, true), notDeletedWhere(post)))
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/soft-delete.ts#L31)

### PermissionDeniedError

Thrown when a row-level policy refuses a write (`useModel(table).as(actor)`): a 403.

```ts
class PermissionDeniedError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string, readonly action: 'change' | 'delete' | 'create' | 'restore' | 'hardDelete');
}
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L112)

### requestActor

The request's user as a model actor (anonymous: `user: null`), for `useModel(table).as(actor)`:
the model's row-level policy then applies to every read and write. `organization` is the
session's active organization with the user's role there (or `null`).

```ts
async function requestActor(event: H3Event): Promise<ModelActor>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
export default defineEventHandler(async (event) => {
  const posts = useModel(tables.post).as(await requestActor(event))
  return posts.find()   // only the posts the policy lets this user see
})
```

**Example**

```ts
export default defineEventHandler(async (event) => {
  const posts = useModel(tables.post).as(await requestActor(event))
  return posts.find()   // only the posts the policy lets this user see
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/models.ts#L52)

### signals

The model signals. Receivers connect per table, run in connection order inside the write's
transaction, and roll the write back by throwing.

```ts
const signals: { preSave: ModelSignal<"preSave">; postSave: ModelSignal<"postSave">; preDelete: ModelSignal<"preDelete">; postDelete: ModelSignal<"postDelete">; }
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
signals.postSave.connect(tables.post, async ({ instance, created, db }) => {
  if (created) await useModel(tables.auditEntry, { db }).create({ message: `New post ${instance.title}` })
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/signals.ts#L59)

### useModel

The model service for `table`, bound to `useDB()` unless `{ db }` is given. Every write is
validated (drizzle-zod, field validators, `clean()`), fires signals and runs in a transaction.

```ts
function useModel<T extends PgTable>(table: T, options: UseModelOptions = {}): ModelService<T>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

| Parameter | Type | Description |
| --- | --- | --- |
| `table` | `T` | The Drizzle table. |
| `options` | `UseModelOptions` | `db`: a database or transaction to use instead of `useDB()`. |

**Example**

```ts
const products = useModel(tables.product)

await products.create({ name: 'Mug', slug: 'mug', price: '9.50' })  // throws ValidationError
const mug = await products.get({ slug: 'mug' })                      // throws DoesNotExistError (404)
await products.update(mug.id, { inStock: false })
const page = await products.paginate({ where: { inStock: true } }, { page: 2, perPage: 20 })
```

**Example**

```ts
const products = useModel(tables.product)

await products.create({ name: 'Mug', slug: 'mug', price: '9.50' })  // throws ValidationError
const mug = await products.get({ slug: 'mug' })                      // throws DoesNotExistError (404)
await products.update(mug.id, { inStock: false })
const page = await products.paginate({ where: { inStock: true } }, { page: 2, perPage: 20 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/models.ts#L35)

### ValidationError

Thrown when a write fails validation; carries one issue per invalid field. Thrown from a route
it becomes a 422 response with `data.issues`, the same shape the admin API returns.

```ts
class ValidationError extends ModelError {
    readonly statusCode;
    readonly statusMessage;
    readonly issues: FieldIssue[];
    declare data: {
        issues: FieldIssue[];
    };
    constructor(input: ValidationErrorInput);
    get fieldErrors(): Record<string, string[]> {
        const out: Record<string, string[]> = {};
        for (const issue of this.issues)
            (out[issue.path] ??= []).push(issue.message);
        return out;
    }
}
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
defineModelMeta(tables.post, {
  clean(row) {
    if (row.published && !row.body) throw new ValidationError({ body: 'Required before publishing.' })
  },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L62)

## paths

### resolveAppPath

Resolves a configured path: absolute paths and URLs (`memory://`) as-is, the rest against `useAppRoot()`.

```ts
function resolveAppPath(path: string): string;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/paths.ts#L29)

### useAppRoot

The app folder, which relative paths in `runtimeConfig` resolve against.
- `nuxt dev`: the app's rootDir.
- A built server started as `node <app>/.output/server/index.mjs`: `<app>`, wherever the build
  was copied to. Otherwise (a process manager, a custom entry): the working directory.
The `manage` CLI resolves the same relative paths against the app folder, so both agree.

```ts
function useAppRoot(): string;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/paths.ts#L13)

## permissions

### adminActionForRequest

Which model permission an `/api/_admin/<model>/…` request needs, by HTTP method.

```ts
function adminActionForRequest(method: string, subpath: string): ModelAction;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L51)

### assertCanGrantPermissions

Anti-escalation for the permission pages: a non-superuser may only grant permissions they
hold themselves. `ids` are the permission ids being added.

```ts
async function assertCanGrantPermissions(access: AuthAccess, ids: readonly number[]): Promise<void>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L70)

### effectiveAdminPermissions

A user's effective permissions on one admin model: their view/add/change/delete grants,
narrowed by the model's static `permissions` config. Superusers get the static config.

```ts
function effectiveAdminPermissions(access: AuthAccess, model: RegisteredAdminModel): AdminModelAccess;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L29)

### getAdminModelAccess

Effective admin permissions of the current request's user on a model.

```ts
async function getAdminModelAccess(event: H3Event, model: RegisteredAdminModel): Promise<AdminModelAccess>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L46)

### parseAdminPath

Splits an `/api/_admin/<slug>/<rest>` path; `slug` is empty for the admin index.

```ts
function parseAdminPath(path: string): {
    slug: string;
    subpath: string;
};
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L88)

### parseGroupId

Parses a positive integer route param (group ids), or throws 400.

```ts
function parseGroupId(raw: string | undefined): number;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L81)

### toAdminPermissions

The admin UI's `{ create, update, delete }` flags for an effective access.

```ts
function toAdminPermissions(access: AdminModelAccess): AdminPermissions;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L41)

### usePermissionsSynced

Resolves once `auth_permission` holds the permissions of every registered admin model
(started at boot by the auth plugin).

```ts
function usePermissionsSynced(): Promise<void>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/permissions.ts#L13)

## ready

### knitToggle

A `dev | always | never` setting (validated by shared/config-schema.ts): `dev` means only under `nuxt dev`.

```ts
function knitToggle(mode: 'dev' | 'always' | 'never'): boolean;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/ready.ts#L6)

### useKnitReady

Resolves once the database is usable. In dev, applies pending migrations first, so a fresh
clone works with just `pnpm dev` (configure with NUXT_KNIT_AUTO_MIGRATE=dev|always|never).

```ts
function useKnitReady(): Promise<void>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/ready.ts#L16)

### useMigrationSource

Where the server reads migrations: the copy bundled into the build (Nitro server assets; read
live from the folder under `nuxt dev`), or `NUXT_KNIT_MIGRATIONS_DIR` when set.

```ts
function useMigrationSource(): MigrationSource;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/ready.ts#L34)

## realtime

### broadcastModel

Connects signal receivers that broadcast the table's writes. Returns a disconnect function.
Call it next to the table, at the bottom of the layer's `server/database/schema.ts`.

```ts
function broadcastModel(table: PgTable, options: BroadcastModelOptions): () => void
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
broadcastModel(comment, {
  channel: row => `comments:post:${row.postId}`,
  events: ['created', 'deleted'],
  serialize: row => ({ id: row.id, authorId: row.authorId, approved: row.approved }),
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/model.ts#L82)

### defineChannel

Declares a channel (or a family of channels, with `*` / `{param}` segments). Export it.
`ctx.params` in `authorize` / `filter` is typed from the pattern's `{name}` segments.

```ts
function defineChannel(name: string, options?: ChannelOptions): ChannelDefinition
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
// layers/blog/server/channels/comments.ts
export const announcements = defineChannel('site:announcements', { authorize: 'public' })
export const inbox = defineChannel('inbox:{userId}', {
  authorize: ctx => ctx.user?.id === ctx.params.userId,
})
export const moderation = defineChannel('moderation', { authorize: 'blog.change_comment' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/channels.ts#L149)

### getRealtimeSession

The session for a set of request headers (the WebSocket upgrade has no h3 event).
Banned users get `null`.

```ts
async function getRealtimeSession(headers: Headers): Promise<AuthSession | null>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/realtime.ts#L40)

### publish

Publishes an event to a channel from any server code: routes, signal receivers, tasks,
`manage` commands. Resolves with the delivered message.

Inside a project a literal channel name has to match a declared channel (`Knit.Channels`); a
non-literal `string` is not checked at compile time.

```ts
function publish<T>(channel: KnitChannelInput, event: string, data: T): Promise<RealtimeMessage>
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
await publish('site:announcements', 'posted', { title: 'Maintenance at 22:00' })

// Send ids and small display fields; clients fetch the rest through the API
await publish(`comments:post:${post.id}`, 'created', { id: comment.id })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/realtime/broker.ts#L410)

### useRealtimeChannels

Every declared channel (each layer's `server/channels/*.ts`).

```ts
function useRealtimeChannels(): ChannelDefinition[];
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/realtime.ts#L21)

### useRealtimeSettings

`runtimeConfig.knit.realtime` and `DATABASE_URL`, validated (shared/config-schema.ts).

```ts
function useRealtimeSettings(): RealtimeSettings;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/realtime.ts#L31)

## resources

### createResourceContext

Builds the context passed to permission rules, scopes, hooks and serializers.

```ts
async function createResourceContext<T extends PgTable>(event: H3Event, resource: ResourceDefinition<T>, action: ResourceAction): Promise<ResourceContext<T>>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/resources.ts#L38)

### findResource

The resource registered under `slug`, or `undefined`.

```ts
function findResource(slug: string): ResourceDefinition | undefined;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/resources.ts#L26)

### resourcePrefix

The configured URL prefix (default `/api/r`).

```ts
function resourcePrefix(): string;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/resources.ts#L32)

### useResourceRegistry

Every registered resource.

```ts
function useResourceRegistry(): ResourceDefinition[];
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/resources.ts#L16)

## security

### assertCsrf

Knit's origin-based CSRF check for one request: throws 403 for a cross-site, cookie-authenticated
POST, PUT, PATCH or DELETE. The security middleware runs it for `/api/**`, and `defineEndpoint()`
routes run it wherever they are mounted (`endpoint: true`). Does nothing when
`NUXT_KNIT_SECURITY_CSRF` is off; `NUXT_KNIT_SECURITY_CSRF_EXEMPT` prefixes are skipped.

```ts
function assertCsrf(event: H3Event, options: {
    endpoint?: boolean;
} = {}): void;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

| Parameter | Type | Description |
| --- | --- | --- |
| `event` | `H3Event<globalThis.EventHandlerRequest>` | The request. |
| `options` | `{ endpoint?: boolean; }` | `endpoint: true` checks the request whatever its path. |

**Example**

```ts
// server/routes/hooks/rebuild.post.ts: a plain handler outside /api/ that changes state
export default defineEventHandler((event) => {
  assertCsrf(event, { endpoint: true })
  // …
})
```

**Example**

```ts
// server/routes/hooks/rebuild.post.ts: a plain handler outside /api/ that changes state
export default defineEventHandler((event) => {
  assertCsrf(event, { endpoint: true })
  // …
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/security.ts#L41)

### getPublicRequestURL

The request URL as the client sees it (honours X-Forwarded-* only with `trustProxy`).

```ts
function getPublicRequestURL(event: H3Event): URL;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/security.ts#L10)

### isHttpsRequest

True if the request reached the site over HTTPS (honouring `X-Forwarded-Proto` when `trustProxy` is on).

```ts
function isHttpsRequest(event: H3Event): boolean;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/security.ts#L16)

### trustedRequestOrigins

Origins allowed to make state-changing requests: this host, NUXT_BETTER_AUTH_URL and trusted origins.

```ts
function trustedRequestOrigins(): string[];
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/security.ts#L21)

### useCspNonce

Per-request CSP nonce (created on first use). Use it for any inline `<script>` you render yourself.

```ts
function useCspNonce(event: H3Event): string;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/security.ts#L60)

### useSecuritySettings

`runtimeConfig.knit.security`, validated once at startup (shared/config-schema.ts).

```ts
function useSecuritySettings(): SecuritySettings;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/security.ts#L5)

## sitemap

### defineSitemap

Defines a sitemap section in a layer's `server/sitemaps/*.ts` (served at `/sitemap.xml`).

```ts
function defineSitemap(urls: SitemapSource): KnitSitemap;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/sitemap.ts#L6)

### getSiteUrl

Public base URL for absolute links (sitemaps, feeds, emails): `knit.siteUrl`, then
NUXT_BETTER_AUTH_URL, then the current request.

```ts
function getSiteUrl(event: H3Event): string;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/sitemap.ts#L14)

## storage

### useFileStorage

The project's file storage: fs at `.data/uploads` by default,
S3-compatible with NUXT_KNIT_STORAGE_DRIVER=s3. Use with `saveFile` / `readFile` / `deleteFile`
from `@knit-framework/core/storage`.

```ts
function useFileStorage(): Storage;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/storage.ts#L29)

### useStorageSettings

`runtimeConfig.knit.storage`, validated (shared/config-schema.ts), with the folder resolved.

```ts
function useStorageSettings(): StorageSettings & {
    maxSize: number;
    allowedTypes: string[];
};
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/storage.ts#L7)

## tasks

### enqueue

Enqueues a task defined in a layer's `server/tasks/*.ts`.
Backend: `runtimeConfig.knit.tasks.backend` (`immediate` runs it now; `database` queues it).

By name, the payload and the result are typed from the task's `defineTask()` (`Knit.Tasks`):

```ts
function enqueue<const N extends KnitTaskName>(task: N, ...args: import("../lib/tasks").EnqueueArgs<import("../lib/tasks").KnitTaskPayload<N>>): Promise<import("../lib/tasks").TaskResultInfo<import("../lib/tasks").KnitTaskResult<N>, N>>
function enqueue<P, R, N extends string>(task: import("../lib/tasks").KnitTask<P, R, N>, payload?: P, options?: import("../lib/tasks").EnqueueOptions): Promise<import("../lib/tasks").TaskResultInfo<R, N>>
function enqueue<S extends string>(task: import("../lib/tasks").KnitDynamicString<S>, payload?: unknown, options?: import("../lib/tasks").EnqueueOptions): Promise<import("../lib/tasks").TaskResultInfo>
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

**Example**

```ts
const info = await enqueue('blog.word-count', { postId: 1 })
```

**Example**

```ts
const info = await enqueue('blog.word-count', { postId: 1 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/tasks.ts#L10)

### getTaskResult

Looks up a queued task's status/result by id (database backend). Narrow on `name`, or name the
task: `getTaskResult<'blog.stats'>(id)`.

```ts
async function getTaskResult<N extends KnitTaskName = KnitTaskName>(id: string): Promise<TaskResultOf<N> | null>;
```

Auto-imported in server code (`server/**`). Tasks, channels and resources import it from `#imports`.

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/utils/tasks.ts#L16)

## See also

- [API reference](index.md)
