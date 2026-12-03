# Database and migrations

Opening a database, applying migrations, and Knit's own tables. For concepts and examples, read the [guide](../models.md#databases).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/db`

### closeDatabase

Closes the underlying client (PGlite flush + close, or the pg pool). Safe to call twice.

```ts
async function closeDatabase(db: KnitClient): Promise<void>;
```

`import { closeDatabase } from '@knit-framework/core/db'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L270)

### createDatabase

Opens a Drizzle database on Postgres (when `url` is set) or on PGlite in `dataDir`. A PGlite
directory is guarded by a lock file, so a second process gets `DatabaseLockedError`. On the
server use `useDB()` instead; this is for scripts and tools outside Nitro.

```ts
function createDatabase<TSchema extends Record<string, unknown>>(options: CreateDatabaseOptions<TSchema>): KnitDatabase<TSchema>;
```

`import { createDatabase } from '@knit-framework/core/db'`

**Example**

```ts
import * as schema from './server/database/schema'
const db = createDatabase({ dataDir: '.data/db', url: resolveDatabaseUrl(), schema })
try {
  const posts = await db.select().from(schema.post)
}
finally {
  await closeDatabase(db)
}
```

**Example**

```ts
import * as schema from './server/database/schema'
const db = createDatabase({ dataDir: '.data/db', url: resolveDatabaseUrl(), schema })
try {
  const posts = await db.select().from(schema.post)
}
finally {
  await closeDatabase(db)
}
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L224)

### CreateDatabaseOptions

Options for `createDatabase`.

```ts
interface CreateDatabaseOptions<TSchema extends Record<string, unknown>> {
    dataDir: string;
    url?: string;
    postgres?: PostgresOptions;
    schema: TSchema;
    logger?: boolean;
}
```

`import { CreateDatabaseOptions } from '@knit-framework/core/db'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `dataDir` | `string` |  | Directory for PGlite's on-disk storage. Use `memory://` for an in-memory database. |
| `url?` | `string` |  | `postgres://…` connection string. When set, node-postgres is used instead of PGlite and `dataDir` is ignored. Typically `process.env.DATABASE_URL` (see `resolveDatabaseUrl`). |
| `postgres?` | `PostgresOptions` |  | Pool size, timeouts, TLS and the direct URL (Postgres only). |
| `schema` | `TSchema` |  | The merged Drizzle schema (every layer's tables), used for relational queries. |
| `logger?` | `boolean` | `false` | Logs every SQL statement with Drizzle's logger. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L100)

### DatabaseBackend

Which driver a database runs on: embedded PGlite or a Postgres server.

```ts
type DatabaseBackend = 'pglite' | 'postgres';
```

`import { DatabaseBackend } from '@knit-framework/core/db'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L41)

### DatabaseLockedError

Thrown when another live process holds the PGlite data directory (error `KNIT_E1201`). PGlite
is single-process: stop the dev server or the other `manage` command and retry.

```ts
class DatabaseLockedError extends KnitError {
    constructor(readonly dataDir: string, readonly pid: number);
}
```

`import { DatabaseLockedError } from '@knit-framework/core/db'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L123)

### DEFAULT_DATA_DIR

Default PGlite data directory, relative to the consuming app's rootDir.

```ts
const DEFAULT_DATA_DIR: ".data/pglite"
```

`import { DEFAULT_DATA_DIR } from '@knit-framework/core/db'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/kernel/constants.ts#L2)

### KnitClient

Driver-specific handle, discriminated by `$backend`.

```ts
type KnitClient = {
    $backend: 'pglite';
    $client: PGlite;
} | {
    $backend: 'postgres';
    $client: pg.Pool;
    $direct: pg.ClientConfig;
};
```

`import { KnitClient } from '@knit-framework/core/db'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L58)

### KnitDatabase

The pg-core Drizzle database, independent of the driver behind it.

```ts
type KnitDatabase<TSchema extends Record<string, unknown>> = PgDatabase<KnitQueryResultHKT, TSchema> & KnitClient;
```

`import { KnitDatabase } from '@knit-framework/core/db'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L96)

### KnitQueryResult

Query-result shape shared by both drivers: PGlite's `Results` and node-postgres' `QueryResult`
both expose `rows`, so `db.execute<T>(sql).rows` is typed identically on either backend.

```ts
interface KnitQueryResult<TRow> {
    rows: TRow[];
}
```

`import { KnitQueryResult } from '@knit-framework/core/db'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `rows` | `TRow[]` |  | The returned rows. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L47)

### PostgresOptions

Connection settings for Postgres (`runtimeConfig.knit.database`).

```ts
interface PostgresOptions {
    poolMax?: number;
    idleTimeout?: number;
    statementTimeout?: number;
    ssl?: '' | 'require' | 'no-verify';
    directUrl?: string;
}
```

`import { PostgresOptions } from '@knit-framework/core/db'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `poolMax?` | `number` |  | Most connections in the pool (default 10). |
| `idleTimeout?` | `number` |  | Seconds an idle connection stays open; 0 keeps it (default 10). |
| `statementTimeout?` | `number` |  | Milliseconds before a query is cancelled; 0 means no limit (default). |
| `ssl?` | `'' | 'require' | 'no-verify'` |  | `require` (verify the certificate), `no-verify`, or `''` (as the URL's sslmode says). |
| `directUrl?` | `string` |  | A direct, non-pooled URL to the same database, for work that needs a session of its own (the migration lock). Set it when `url` goes through a transaction pooler. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/db.ts#L68)

## `@knit-framework/core/migrations`

### applyMigrations

Applies pending migrations; returns the names that were applied. On Postgres it holds an
advisory lock for the duration, and re-reads the applied state once the lock is held, so
concurrent callers wait for each other instead of applying the same migration twice.

```ts
async function applyMigrations<T extends Record<string, unknown>>(db: KnitDatabase<T>, migrations: MigrationsInput): Promise<string[]>;
```

`import { applyMigrations } from '@knit-framework/core/migrations'`

| Parameter | Type | Description |
| --- | --- | --- |
| `db` | `KnitDatabase<T>` |  |
| `migrations` | `MigrationsInput` | A migrations folder (the one `makemigrations` writes), or a `MigrationSource`. |

**Example**

```ts
const applied = await applyMigrations(db, 'server/database/migrations')
console.log(applied.length ? `Applied ${applied.join(', ')}` : 'No migrations to apply.')
```

**Example**

```ts
const applied = await applyMigrations(db, 'server/database/migrations')
console.log(applied.length ? `Applied ${applied.join(', ')}` : 'No migrations to apply.')
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L179)

### directoryMigrations

Migrations in a folder on disk (what `makemigrations` writes).

```ts
function directoryMigrations(migrationsDir: string): MigrationSource;
```

`import { directoryMigrations } from '@knit-framework/core/migrations'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L61)

### MigrationEntry

One migration and whether it has been applied, as listed by `migrationStatus`.

```ts
interface MigrationEntry {
    name: string;
    when: number;
    applied: boolean;
}
```

`import { MigrationEntry } from '@knit-framework/core/migrations'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | File name without extension, e.g. `0000_initial`. |
| `when` | `number` |  | Generation timestamp (ms), as recorded in the journal. |
| `applied` | `boolean` |  | `true` when the database already has it. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L32)

### MigrationJournal

drizzle-kit's `meta/_journal.json`: the ordered list of migrations.

```ts
interface MigrationJournal {
    entries: {
        idx: number;
        when: number;
        tag: string;
        breakpoints?: boolean;
    }[];
}
```

`import { MigrationJournal } from '@knit-framework/core/migrations'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `entries` | `{ idx: number, when: number, tag: string, breakpoints?: boolean }[]` |  | One entry per migration; `tag` is the SQL file name without `.sql`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L42)

### MigrationsInput

A migrations folder path, or any `MigrationSource`.

```ts
type MigrationsInput = string | MigrationSource;
```

`import { MigrationsInput } from '@knit-framework/core/migrations'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L58)

### MigrationSource

Where migrations are read from: drizzle-kit's `meta/_journal.json` plus one `<tag>.sql` per entry.

```ts
interface MigrationSource {
    label: string;
    journal(): Promise<MigrationJournal | undefined>;
    read(tag: string): Promise<string>;
}
```

`import { MigrationSource } from '@knit-framework/core/migrations'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` |  | Human-readable location, for error messages. |
| `journal` | `() => Promise<MigrationJournal | undefined>` |  | The journal, or `undefined` when there are no migrations yet. |
| `read` | `(tag: string) => Promise<string>` |  | The SQL of one migration. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L48)

### migrationStatus

Every migration in the source, marked applied/pending.

```ts
async function migrationStatus<T extends Record<string, unknown>>(db: KnitDatabase<T>, migrations: MigrationsInput): Promise<MigrationEntry[]>;
```

`import { migrationStatus } from '@knit-framework/core/migrations'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L121)

### readMigrationSql

Reads `<migrationsDir>/<tag>.sql` split into statements.

```ts
function readMigrationSql(migrationsDir: string, name: string): {
    name: string;
    statements: string[];
};
```

`import { readMigrationSql } from '@knit-framework/core/migrations'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/migrations.ts#L84)

## `@knit-framework/core/schema`

### account

`auth_account`: a user's sign-in methods (the email/password hash, or a social provider's tokens).

```ts
const account: PgTable // auth_account: id, accountId, providerId, userId, accessToken, refreshToken, idToken, accessTokenExpiresAt, refreshTokenExpiresAt, scope, password, createdAt, updatedAt
```

`import { account } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L64)

### adminLogEntry

Admin history. Written by the admin's write
endpoints and actions; read by the dashboard's "Recent actions" and each object's History page.

```ts
const adminLogEntry: PgTable // admin_log_entry: id, actionTime, userId, model, objectId, objectRepr, actionFlag, changeMessage
```

`import { adminLogEntry } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L314)

### AdminLogEntryRow

A row of `admin_log_entry` (the admin history).

```ts
type AdminLogEntryRow = typeof adminLogEntry.$inferSelect;
```

`import { AdminLogEntryRow } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L428)

### apiToken

API tokens: keys a script, a mobile app or another server sends as `Authorization: Bearer …`
to act as a user. Only a hash of the token is stored.

```ts
const apiToken: PgTable // knit_api_token: id, userId, name, start, hash, permissions, expiresAt, lastUsedAt, revokedAt, createdAt
```

`import { apiToken } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L379)

### ApiTokenRow

A row of `knit_api_token`.

```ts
type ApiTokenRow = typeof apiToken.$inferSelect;
```

`import { ApiTokenRow } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L430)

### authGroup

A named set of permissions that users can belong to.

```ts
const authGroup: PgTable // auth_group: id, name, createdAt, updatedAt
```

`import { authGroup } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L218)

### AuthGroup

A row of `auth_group`.

```ts
type AuthGroup = typeof authGroup.$inferSelect;
```

`import { AuthGroup } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L424)

### authGroupPermissions

`auth_group_permissions`: the permissions each group grants.

```ts
const authGroupPermissions: PgTable // auth_group_permissions: id, groupId, permissionId
```

`import { authGroupPermissions } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L271)

### authPermission

One permission, addressed as `<app>.<codename>`, e.g. `blog.change_post`.
Rows for registered admin models are created automatically at startup.

```ts
const authPermission: PgTable // auth_permission: id, app, model, codename, name, createdAt
```

`import { authPermission } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L229)

### AuthPermission

A row of `auth_permission`.

```ts
type AuthPermission = typeof authPermission.$inferSelect;
```

`import { AuthPermission } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L426)

### authUserGroups

`auth_user_groups`: which groups each user belongs to.

```ts
const authUserGroups: PgTable // auth_user_groups: id, userId, groupId
```

`import { authUserGroups } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L250)

### authUserPermissions

`auth_user_permissions`: permissions granted to a user directly, besides those of their groups.

```ts
const authUserPermissions: PgTable // auth_user_permissions: id, userId, permissionId
```

`import { authUserPermissions } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L292)

### invitation

`auth_invitation`: an emailed invitation to join an organization (`pending`, `accepted`, `rejected` or `canceled`).

```ts
const invitation: PgTable // auth_invitation: id, organizationId, email, role, status, expiresAt, inviterId, createdAt
```

`import { invitation } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L191)

### knitHistory

`knit_history`: field-level change history of the models with `defineModelMeta(table, { history })`,
written by `useModel` inside each write's transaction. `changes` is `{ field: [before, after] }`.

```ts
const knitHistory: PgTable // knit_history: id, time, table, objectId, action, userId, changes, requestId
```

`import { knitHistory } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L338)

### KnitHistoryRow

A row of `knit_history` (the model change history).

```ts
type KnitHistoryRow = typeof knitHistory.$inferSelect;
```

`import { KnitHistoryRow } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L432)

### knitRateLimit

Rate limit counts for the `database` store: one row per caller and window.

```ts
const knitRateLimit: PgTable // knit_rate_limit: key, count, expiresAt
```

`import { knitRateLimit } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L362)

### knitTask

`knit_task`: the database task queue (one row per enqueued task run).

```ts
const knitTask: PgTable // knit_task: id, name, payload, status, attempts, maxAttempts, result, error, runAt, startedAt, finishedAt, lockedBy, lockedUntil, traceContext, createdAt, updatedAt
```

`import { knitTask } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L13)

### knitTaskSchedule

`knit_task_schedule`: one row per scheduled run (task name and the cron time it was due); inserting
the row is how exactly one process claims each run.

```ts
const knitTaskSchedule: PgTable // knit_task_schedule: name, runAt, claimedBy, createdAt
```

`import { knitTaskSchedule } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L53)

### member

`auth_member`: a user's membership in an organization, with their role there (`owner`, `admin` or `member`; comma-separated for several).

```ts
const member: PgTable // auth_member: id, organizationId, userId, role, createdAt
```

`import { member } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L168)

### organization

`auth_organization`: an organization (a team, a company, a customer account) users belong to.

```ts
const organization: PgTable // auth_organization: id, name, slug, logo, metadata, createdAt
```

`import { organization } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L153)

### passkey

`auth_passkey`: a user's registered passkeys (WebAuthn credentials).

```ts
const passkey: PgTable // auth_passkey: id, name, publicKey, userId, credentialID, counter, deviceType, backedUp, transports, aaguid, createdAt
```

`import { passkey } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L125)

### searchIndex

> **Experimental.** May change in a minor release; the changelog says when it does.

A GIN index on a `searchVector()` column, for the table's extra config, so searches don't read
every row. Named `<table>_<column>_idx`.

```ts
function searchIndex(column: PgColumn);
```

`import { searchIndex } from '@knit-framework/core/schema'`

| Parameter | Type | Description |
| --- | --- | --- |
| `column` | `PgColumn<ColumnBaseConfig<ColumnDataType, string>, {}, {}>` | The search-vector column (`t.search`). |

**Example**

```ts
export const post = pgTable('blog_post', { …, search: searchVector('search', { title: 'A' }) }, t => [searchIndex(t.search)])
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L111)

### searchVector

> **Experimental.** May change in a minor release; the changelog says when it does.

A generated `tsvector` column for full-text search, kept up to date by the database from the
listed columns: `setweight(to_tsvector(language, coalesce(column, '')), weight)` for each, joined.
Pair it with `searchIndex()` and `defineModelMeta(table, { search })`.

```ts
function searchVector(name: string, weights: Readonly<Record<string, SearchWeight>>, options: SearchVectorOptions = {});
```

`import { searchVector } from '@knit-framework/core/schema'`

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | `string` | The database column name. |
| `weights` | `Readonly<Record<string, SearchWeight>>` | SQL column names to index, each with its weight (`A` counts most). |
| `options` | `SearchVectorOptions` | `language`: the text-search configuration (default `english`). |

**Example**

```ts
import { searchIndex, searchVector } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  body: text('body').notNull().default(''),
  search: searchVector('search', { title: 'A', body: 'B' }),
}, t => [searchIndex(t.search)])
defineModelMeta(post, { search: 'search' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L85)

### SearchVectorOptions

> **Experimental.** May change in a minor release; the changelog says when it does.

Options for `searchVector()`.

```ts
interface SearchVectorOptions {
    language?: string;
}
```

`import { SearchVectorOptions } from '@knit-framework/core/schema'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `language?` | `string` | `'english'` | The text-search configuration (`english`, `german`, `simple`, …): it decides stemming and stop words. Searches use the same one. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L23)

### SearchWeight

> **Experimental.** May change in a minor release; the changelog says when it does.

A search-vector field's weight: `A` counts most, `D` least.

```ts
type SearchWeight = 'A' | 'B' | 'C' | 'D';
```

`import { SearchWeight } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L17)

### session

`auth_session`: Better Auth sign-in sessions, one row per signed-in browser or device.

```ts
const session: PgTable // auth_session: id, expiresAt, token, ipAddress, userAgent, userId, impersonatedBy, activeOrganizationId, createdAt, updatedAt
```

`import { session } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L40)

### Session

A row of `auth_session`.

```ts
type Session = typeof session.$inferSelect;
```

`import { Session } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L422)

### softDeleteColumn

A nullable `timestamp with time zone` column for `defineModelMeta(table, { softDelete })`: set
when the row is moved to the trash, `null` while it is live.

```ts
function softDeleteColumn(name = 'deleted_at');
```

`import { softDeleteColumn } from '@knit-framework/core/schema'`

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | `string` | The database column name. |

**Example**

```ts
import { softDeleteColumn } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  deletedAt: softDeleteColumn(),
})
defineModelMeta(post, { softDelete: 'deletedAt' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L62)

### twoFactor

`auth_two_factor`: a user's authenticator-app secret and backup codes (both encrypted), once two-factor authentication is set up.

```ts
const twoFactor: PgTable // auth_two_factor: id, secret, backupCodes, userId, verified, failedVerificationCount, lockedUntil
```

`import { twoFactor } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L105)

### user

`auth_user`: Better Auth users, with the admin plugin's `role` and ban fields and the two-factor plugin's flag.

```ts
const user: PgTable // auth_user: id, name, email, emailVerified, image, role, banned, banReason, banExpires, twoFactorEnabled, createdAt, updatedAt
```

`import { user } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L20)

### User

A row of `auth_user`.

```ts
type User = typeof user.$inferSelect;
```

`import { User } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L420)

### verification

`auth_verification`: short-lived Better Auth tokens (email verification, password reset).

```ts
const verification: PgTable // auth_verification: id, identifier, value, expiresAt, createdAt, updatedAt
```

`import { verification } from '@knit-framework/core/schema'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/database/schema.ts#L89)

## See also

- [API reference](index.md)
