# Models

The model service (`useModel`), model metadata, validation errors and signals. For concepts and examples, read the [guide](../models.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/models`

### ActorOrganization

> **Experimental.** May change in a minor release; the changelog says when it does.

The organization a request acts in: the session's active organization and the user's role there.

```ts
interface ActorOrganization {
    id: string;
    role: string;
}
```

`import { ActorOrganization } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` |  | The organization's id (`auth_organization.id`). |
| `role` | `string` |  | The user's role in it: `owner`, `admin` or `member` (comma-separated when they have several). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L19)

### allRules

Row rule: every rule allows.

```ts
function allRules<T extends PgTable>(...rules: PolicyRule<T>[]): (ctx: PolicyContext<T>) => Promise<boolean>;
```

`import { allRules } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L162)

### atomic

Runs `work` in a transaction. Callbacks registered with `onCommit(tx, …)` run after the
outermost `atomic()` commits, and are dropped if it rolls back. Nested calls (a model write made
with `{ db: tx }` from a signal receiver) become savepoints whose callbacks join the outer queue.

```ts
async function atomic<R>(db: ModelDatabase, work: (tx: ModelDatabase) => Promise<R>): Promise<R>;
```

`import { atomic } from '@knit-framework/core/models'`

**Example**

```ts
await atomic(useDB(), async (tx) => {
  const order = await useModel(tables.order, { db: tx }).create({ customerId, total: '20.00' })
  await useModel(tables.orderLine, { db: tx }).create({ orderId: order.id, sku: 'mug', quantity: 2 })
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/transaction.ts#L67)

### checkPolicyRule

Evaluates a rule; no rule allows.

```ts
async function checkPolicyRule<T extends PgTable>(rule: PolicyRule<T> | undefined, ctx: PolicyContext<T>): Promise<boolean>;
```

`import { checkPolicyRule } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L105)

### CleanContext

The second argument of a model's `clean()` hook.

```ts
interface CleanContext<T extends PgTable> {
    created: boolean;
    existing?: Row<T>;
    db: ModelDatabase;
}
```

`import { CleanContext } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `created` | `boolean` |  | `true` on create, `false` on update. |
| `existing?` | `Row<T>` |  | The stored row, on update. |
| `db` | `ModelDatabase` |  | The transaction the write runs in. Use it for any query `clean()` makes. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L124)

### CommitCallback

A function deferred with `onCommit`, run once the transaction commits.

```ts
type CommitCallback = () => void | Promise<void>;
```

`import { CommitCallback } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/transaction.ts#L13)

### CursorPage

> **Experimental.** May change in a minor release; the changelog says when it does.

One page of a cursor list, returned by `paginateCursor`. There is no total: nothing is counted.

```ts
interface CursorPage<TItem> {
    items: TItem[];
    next: string | null;
    perPage: number;
}
```

`import { CursorPage } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `TItem[]` |  | The rows on this page. |
| `next` | `string | null` |  | Pass as `after` for the next page; `null` on the last page. |
| `perPage` | `number` |  | Page size used. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L91)

### CursorPaginateOptions

> **Experimental.** May change in a minor release; the changelog says when it does.

Page selection for `paginateCursor`.

```ts
interface CursorPaginateOptions {
    after?: string | null | undefined;
    perPage?: number;
}
```

`import { CursorPaginateOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `after?` | `string | null | undefined` |  | The `next` cursor of the page before; omit for the first page. |
| `perPage?` | `number` |  | Items per page (1–1000). Default: the model's `perPage` meta, else 25. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L80)

### defineModelMeta

Declares model options. Call it once
per table, next to the table (e.g. at the bottom of the layer's `server/database/schema.ts`,
which both the server and the CLI load). Returns the meta for convenience.

```ts
function defineModelMeta<T extends PgTable>(table: T, meta: ModelMeta<T>): ModelMeta<T>;
```

`import { defineModelMeta } from '@knit-framework/core/models'`

**Example**

```ts
defineModelMeta(post, {
  ordering: ['-createdAt'],
  perPage: 20,
  validators: { slug: [v => (v && !/^[a-z0-9-]+$/.test(v) ? 'Lowercase letters, digits and hyphens.' : undefined)] },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L50)

### DeleteArgs

What a `preDelete` or `postDelete` receiver gets.

```ts
interface DeleteArgs<T extends PgTable> {
    table: T;
    instance: Row<T>;
    soft: boolean;
    db: ModelDatabase;
    actor: ModelActor | null;
}
```

`import { DeleteArgs } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `T` |  | The table the row belongs to. |
| `instance` | `Row<T>` |  | The row being deleted, as it was stored. For a soft delete, `postDelete` gets the row with its soft-delete field set. |
| `soft` | `boolean` |  | `true` when the row is moved to the trash (soft delete) instead of being removed. |
| `db` | `ModelDatabase` |  | The transaction the delete runs in. Use it for any query the receiver makes. |
| `actor` | `ModelActor | null` |  | Who is deleting (see `PreSaveArgs.actor`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L243)

### DeletedMode

Which rows of a soft-delete model a read sees: live ones (`exclude`), all (`include`) or the trash (`only`).

```ts
type DeletedMode = 'exclude' | 'include' | 'only';
```

`import { DeletedMode } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/soft-delete.ts#L13)

### DoesNotExistError

Thrown when no row matches.

```ts
class DoesNotExistError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string);
}
```

`import { DoesNotExistError } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L100)

### FieldIssue

One field-level problem. `path` is the field key (`''` for errors not tied to one field).

```ts
interface FieldIssue {
    path: string;
    message: string;
}
```

`import { FieldIssue } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` |  | Field key the issue belongs to (`''` for a row-level error; dotted for nested JSON paths). |
| `message` | `string` |  | Human-readable message, shown next to the field. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L9)

### FieldKey

Field (JS property) names of a table.

```ts
type FieldKey<T extends PgTable> = Extract<keyof Row<T>, string>;
```

`import { FieldKey } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L17)

### FieldValidator

A field validator. Return an error message, or nothing when the
value is valid. Throwing a `ValidationError` also works.

```ts
type FieldValidator<T extends PgTable, K extends FieldKey<T>> = (value: Row<T>[K] | undefined, row: Partial<Row<T>>, info: {
    db: ModelDatabase;
}) => MaybePromise<string | undefined | void>;
```

`import { FieldValidator } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L116)

### FindOptions

Query options for `find`, `filter`, `first` and `paginate`.

```ts
interface FindOptions<T extends PgTable> {
    where?: WhereInput<T>;
    orderBy?: OrderInput<T> | readonly OrderInput<T>[];
    limit?: number;
    offset?: number;
    search?: string;
}
```

`import { FindOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `where?` | `WhereInput<T>` |  | Rows to match. Omitted: every row. |
| `orderBy?` | `OrderInput<T> | readonly OrderInput<T>[]` |  | Sort order, one entry or several. Defaults to the model's `ordering` meta. |
| `limit?` | `number` |  | Most rows to return. Omitted: no limit. |
| `offset?` | `number` |  | Rows to skip before the first one returned. |
| `search?` | `string` |  | Full-text search (the model's `search` vector): only rows matching this text, as a web search box reads it (`"exact phrase"`, `-word`, `or`). Without `orderBy`, best matches come first. Needs `defineModelMeta(table, { search })`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L34)

### getModelMeta

The table's meta with defaults filled in.

```ts
function getModelMeta<T extends PgTable>(table: T): ResolvedModelMeta<T>;
```

`import { getModelMeta } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L93)

### hasOrganizationRole

> **Experimental.** May change in a minor release; the changelog says when it does.

Row rule: the actor has one of `roles` in the active organization.

```ts
function hasOrganizationRole<T extends PgTable>(...roles: string[]): (ctx: PolicyContext<T>) => boolean;
```

`import { hasOrganizationRole } from '@knit-framework/core/models'`

**Example**

```ts
defineModelMeta(project, { policy: { delete: hasOrganizationRole('owner', 'admin') } })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L157)

### HistoryAction

> **Experimental.** May change in a minor release; the changelog says when it does.

What a change-history entry records: `create`, `update`, `delete`, `soft_delete` or `restore`.

```ts
type HistoryAction = 'create' | 'update' | 'delete' | 'soft_delete' | 'restore';
```

`import { HistoryAction } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L277)

### HistoryEntry

> **Experimental.** May change in a minor release; the changelog says when it does.

One change-history entry, as `useModel(table).history(id)` returns it.

```ts
interface HistoryEntry {
    id: number;
    time: Date;
    table: string;
    objectId: string;
    action: HistoryAction;
    userId: string | null;
    impersonatedUserId?: string;
    actorId?: string;
    changes: Record<string, [
        unknown,
        unknown
    ]>;
    requestId: string | null;
}
```

`import { HistoryEntry } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `number` |  | Entry id. |
| `time` | `Date` |  | When the write committed its transaction's work. |
| `table` | `string` |  | The SQL table name. |
| `objectId` | `string` |  | The row's primary key, as text. |
| `action` | `HistoryAction` |  | What happened. |
| `userId` | `string | null` |  | Who did it, or `null` (a task, a command, a deleted user, an actor that is not a user). While an admin impersonates someone, this is the admin; see `impersonatedUserId`. |
| `impersonatedUserId?` | `string` |  | Set when the write was made while impersonating: the user the admin (`userId`) was signed in as. |
| `actorId?` | `string` |  | The actor's id when it is not a row of `auth_user` (a service actor); `userId` is then `null`. |
| `changes` | `Record<string, [unknown, unknown]>` |  | The changed fields as `{ field: [before, after] }` (JSON values: dates as ISO strings). A create has `null` befores, a delete `null` afters, a hard delete of a soft-delete model no fields at all. Redacted values are `'[redacted]'`. |
| `requestId` | `string | null` |  | The request that made the change (`x-request-id`), when there was one. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L283)

### inActiveOrganization

> **Experimental.** May change in a minor release; the changelog says when it does.

Scope: only the rows whose `field` holds the actor's active organization. Without an active
organization the scope matches no rows.

```ts
function inActiveOrganization<T extends PgTable>(field: keyof Row<T> & string): (ctx: PolicyContext<T>) => WhereInput<T>;
```

`import { inActiveOrganization } from '@knit-framework/core/models'`

**Example**

```ts
defineModelMeta(project, {
  policy: { scope: inActiveOrganization('organizationId'), assignOrganization: 'organizationId' },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L145)

### inAtomicBlock

True while `db` is a transaction opened by `atomic()`.

```ts
function inAtomicBlock(db: ModelDatabase): boolean;
```

`import { inAtomicBlock } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/transaction.ts#L94)

### InvalidCursorError

> **Experimental.** May change in a minor release; the changelog says when it does.

400: the cursor is malformed, or belongs to a list with another ordering.

```ts
class InvalidCursorError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(reason: string);
}
```

`import { InvalidCursorError } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/keyset.ts#L28)

### isRowOwner

Row rule: the row's `field` holds the actor's user id.

```ts
function isRowOwner<T extends PgTable>(field: keyof Row<T> & string): (ctx: PolicyContext<T>) => boolean;
```

`import { isRowOwner } from '@knit-framework/core/models'`

**Example**

```ts
defineModelMeta(posts, { policy: { change: isRowOwner('authorId') } })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L130)

### MaybePromise

A value, or a promise of one.

```ts
type MaybePromise<T> = T | Promise<T>;
```

`import { MaybePromise } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L110)

### ModelActor

Who is acting: the signed-in user (or `null`), what they may do, and the organization they act in.

```ts
interface ModelActor {
    user: {
        id: string;
        [key: string]: unknown;
    } | null;
    access: AuthAccess;
    organization?: ActorOrganization | null;
}
```

`import { ModelActor } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `user` | `{ id: string, [key: string]: unknown } | null` |  | The signed-in user, or `null` for an anonymous request. |
| `access` | `AuthAccess` |  | Their effective access (superuser, staff, permissions). |
| `organization?` | `ActorOrganization | null` |  | The active organization and the user's role in it, or `null`/absent when there is none (organizations off, none chosen, or no longer a member). `requestActor(event)` fills it. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L27)

### ModelDatabase

Anything with the pg-core query API: `useDB()`, a CLI database, or a transaction (`tx`).
Signal handlers receive the transaction the write runs in.

```ts
type ModelDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>, TablesRelationalConfig>;
```

`import { ModelDatabase } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L10)

### ModelError

Base class for model errors. h3 recognises errors by the static `__h3_error__` flag (without
importing h3, so this file stays usable from the CLI): thrown from a Nitro handler, the
status code, message and `data` reach the client as-is, in production too. A plain Error
would be masked as a 500 "Server Error" there.

```ts
abstract class ModelError extends Error {
    static readonly __h3_error__;
    abstract readonly statusCode: number;
    abstract readonly statusMessage: string;
    readonly fatal;
    readonly unhandled;
    data?: unknown;
    toJSON(): {
        message: string;
        statusCode: number;
        statusMessage: string;
        data?: unknown;
    };
}
```

`import { ModelError } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L31)

### ModelMeta

Model options for one table, passed to `defineModelMeta`: names, default ordering and page
size, field validators and a model-wide `clean()` hook.

```ts
interface ModelMeta<T extends PgTable> {
    verboseName?: string;
    verboseNamePlural?: string;
    ordering?: readonly (FieldKey<T> | `-${FieldKey<T>}`)[];
    searchFields?: readonly FieldKey<T>[];
    perPage?: number;
    validators?: {
        [K in FieldKey<T>]?: readonly FieldValidator<T, K>[];
    };
    clean?: (row: Partial<Row<T>>, context: CleanContext<T>) => MaybePromise<Partial<NewRow<T>> | undefined | void>;
    policy?: ModelPolicy<T>;
    softDelete?: FieldKey<T>;
    history?: boolean | {
        exclude?: readonly FieldKey<T>[];
        purgeOnHardDelete?: boolean;
    };
    search?: FieldKey<T>;
}
```

`import { ModelMeta } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `verboseName?` | `string` |  | Human-readable singular name, also the label in the admin and resources. Default: the table name without its app prefix (`blog_post` -> `post`). |
| `verboseNamePlural?` | `string` |  | Human-readable plural name. Default: `verboseName + 's'`. |
| `ordering?` | `readonly (FieldKey<T> | '-${FieldKey<T>}')[]` |  | Default order for `find`/`paginate`, the admin list and resources, e.g. `['-createdAt']`. |
| `searchFields?` | `readonly FieldKey<T>[]` |  | Text fields the admin search box and a resource's `?q=` match. The admin and resources use the ones they show; their own `searchFields` replaces the list (`[]` turns the search off). |
| `perPage?` | `number` |  | Default page size for `paginate`. |
| `validators?` | `{ [K in FieldKey<T>]?: readonly FieldValidator<T, K>[] }` |  | Per-field validators, run on create (every listed field) and update (changed fields). |
| `clean?` | `(row: Partial<Row<T>>, context: CleanContext<T>) => MaybePromise<Partial<NewRow<T>> | undefined | void>` |  | Model-wide validation, run after field validation on every create/update. On update, `row` is the stored row merged with the changes. Throw a `ValidationError` to reject, mutate `row` or return changes to normalise values. |
| `policy?` | `ModelPolicy<T>` |  | Row-level permissions: which rows a user may see, change, delete or create. Respected by the admin, resources and realtime broadcasts, and by `useModel(table).as(actor)`. See docs/permissions.md. |
| `softDelete?` | `FieldKey<T>` |  | Soft delete: the field (a nullable timestamp, see `softDeleteColumn()`) that `delete()` sets instead of removing the row. Reads skip rows where it is set (`withDeleted()` / `onlyDeleted()` include them), `restore(id)` clears it, and `hardDelete(id)` removes the row for good. See docs/models.md#soft-delete. |
| `history?` | `boolean | { exclude?: readonly FieldKey<T>[] /** * Whether 'hardDelete()' also deletes the row's earlier history entries. * @default true */ purgeOnHardDelete?: boolean }` |  | Change history: every create, update, delete and restore made through `useModel` is recorded in `knit_history`, field by field, inside the write's transaction. `exclude` lists fields never recorded. Secret-looking fields (and secret-looking keys inside JSON values) are recorded as changed without their values; file fields keep only their storage key. Read it with `useModel(table).history(id)`. `hardDelete()` records who removed the row and when, without its field values, and deletes the row's earlier entries (they hold its values); `purgeOnHardDelete: false` keeps them. |
| `search?` | `FieldKey<T>` |  | Full-text search: the field holding the search vector (see `searchVector()`). Enables `useModel(table).search(q)`, `find({ search })`, and ranked `?q=` searches in the admin and resources. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L137)

### ModelPolicy

Row-level permissions for one model.

```ts
interface ModelPolicy<T extends PgTable> {
    scope?: (ctx: PolicyContext<T>) => MaybePromise<WhereInput<T> | undefined>;
    view?: PolicyRule<T>;
    change?: PolicyRule<T>;
    delete?: PolicyRule<T>;
    create?: PolicyRule<T>;
    assignOwner?: keyof Row<T> & string;
    assignOrganization?: keyof Row<T> & string;
}
```

`import { ModelPolicy } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `scope?` | `(ctx: PolicyContext<T>) => MaybePromise<WhereInput<T> | undefined>` |  | The rows the actor may see at all, as a filter (`{ authorId: ctx.user?.id }`); `undefined` means every row. Applied to every read; a row outside it is "not found" (404). |
| `view?` | `PolicyRule<T>` |  | May the actor see this row (beyond `scope`)? Failing it is "not found" (404). |
| `change?` | `PolicyRule<T>` |  | May the actor change this row? Checked against the stored row; failing it is a 403. |
| `delete?` | `PolicyRule<T>` |  | May the actor delete this row? Failing it is a 403. |
| `create?` | `PolicyRule<T>` |  | May the actor create a row with these values (`ctx.values`)? Failing it is a 403. |
| `assignOwner?` | `keyof Row<T> & string` |  | On create by a signed-in actor (superusers included), set this field to their user id when it is empty: the author of a post, the owner of a document. |
| `assignOrganization?` | `keyof Row<T> & string` |  | On create, set this field to the actor's active organization when it is empty. Acting as anyone but a superuser, a row may only be created in, or moved to, the active organization (anything else is a 403). Pair it with `scope: inActiveOrganization(field)`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L66)

### ModelRequestContext

What the provider returns about the current request.

```ts
interface ModelRequestContext {
    actor: ModelActor | null;
    requestId: string | null;
    impersonatedBy?: string | null;
}
```

`import { ModelRequestContext } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `actor` | `ModelActor | null` |  | The signed-in user, when the request has already resolved its session. |
| `requestId` | `string | null` |  | The request's id (`x-request-id`). |
| `impersonatedBy?` | `string | null` |  | The id of the admin who is impersonating `actor` in this request, when the session is an impersonation. Change history then names the admin as the writer and keeps `actor` as the impersonated user. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/context.ts#L9)

### ModelService

Reads and writes one table, returned by `useModel`. Every write is validated (the table's
drizzle-zod schema, then the model's field validators and `clean()`), fires the model signals
and runs in a transaction.

```ts
interface ModelService<T extends PgTable> {
    readonly table: T;
    readonly meta: ResolvedModelMeta<T>;
    readonly pk: string;
    readonly db: ModelDatabase;
    get(target: PrimaryKeyValue | WhereInput<T>): Promise<Row<T>>;
    first(query?: FindOptions<T>): Promise<Row<T> | undefined>;
    find(query?: FindOptions<T>): Promise<Row<T>[]>;
    filter(query?: FindOptions<T>): Promise<Row<T>[]>;
    count(where?: WhereInput<T>): Promise<number>;
    exists(where?: WhereInput<T>): Promise<boolean>;
    paginate(query: FindOptions<T> | undefined, options?: PaginateOptions): Promise<Page<Row<T>>>;
    paginateCursor(query: FindOptions<T> | undefined, options?: CursorPaginateOptions): Promise<CursorPage<Row<T>>>;
    create(data: NewRow<T>, options?: WriteOptions): Promise<Row<T>>;
    createFromInput(input: unknown, options?: WriteOptions): Promise<Row<T>>;
    update(id: PrimaryKeyValue, data: Partial<NewRow<T>>, options?: WriteOptions): Promise<Row<T>>;
    updateFromInput(id: PrimaryKeyValue, input: unknown, options?: WriteOptions): Promise<Row<T>>;
    delete(id: PrimaryKeyValue): Promise<Row<T>>;
    bulkDelete(target: readonly PrimaryKeyValue[] | WhereInput<T>): Promise<number>;
    withDeleted(): ModelService<T>;
    onlyDeleted(): ModelService<T>;
    restore(id: PrimaryKeyValue): Promise<Row<T>>;
    hardDelete(id: PrimaryKeyValue): Promise<Row<T>>;
    history(id: PrimaryKeyValue): Promise<HistoryEntry[]>;
    search(q: string, options?: SearchOptions<T>): Promise<SearchResult<T>[]>;
    as(actor: ModelActor): ModelService<T>;
    can(action: 'view' | 'change' | 'delete', row: Row<T>): Promise<boolean>;
}
```

`import { ModelService } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `T` |  | The Drizzle table this service works on. |
| `meta` | `ResolvedModelMeta<T>` |  | The table's model options, with defaults filled in. |
| `pk` | `string` |  | JS key of the primary key column. |
| `db` | `ModelDatabase` |  | The database or transaction queries run on. |
| `get` | `(target: PrimaryKeyValue | WhereInput<T>) => Promise<Row<T>>` |  | One row by primary key or filter. Throws `DoesNotExistError` / `MultipleObjectsReturnedError`. |
| `first` | `(query?: FindOptions<T>) => Promise<Row<T> | undefined>` |  | The first matching row, or `undefined`. |
| `find` | `(query?: FindOptions<T>) => Promise<Row<T>[]>` |  | Matching rows, in the given order (default: the `ordering` meta). |
| `filter` | `(query?: FindOptions<T>) => Promise<Row<T>[]>` |  | Alias of `find`. |
| `count` | `(where?: WhereInput<T>) => Promise<number>` |  | Number of matching rows (every row without a filter). |
| `exists` | `(where?: WhereInput<T>) => Promise<boolean>` |  | True if at least one row matches. |
| `paginate` | `(query: FindOptions<T> | undefined, options?: PaginateOptions) => Promise<Page<Row<T>>>` |  | One page of matching rows plus the total count. `perPage` is clamped to 1–1000 and defaults to the `perPage` meta, else 25. |
| `paginateCursor` | `(query: FindOptions<T> | undefined, options?: CursorPaginateOptions) => Promise<CursorPage<Row<T>>>` |  | One page of matching rows by cursor: no count, and every page costs the same, however deep. For large tables and "load more" lists. Rows come in `orderBy` (default: the model's `ordering`), then by primary key; pass the page's `next` as `after` for the one that follows. `orderBy` takes field names only (no SQL expressions). With `search`, rows are filtered by the search and keep that ordering (not best match first). A malformed cursor throws `InvalidCursorError` (a 400). |
| `create` | `(data: NewRow<T>, options?: WriteOptions) => Promise<Row<T>>` |  | Validates and inserts a row, firing `preSave` / `postSave`. Throws `ValidationError` with field-level issues (unique, foreign-key and not-null violations included). |
| `createFromInput` | `(input: unknown, options?: WriteOptions) => Promise<Row<T>>` |  | Like `create`, for untrusted payloads (request bodies, fixtures): strings are coerced. Neither accepts a value for the `softDelete` field (a `ValidationError`): rows reach the trash through `delete()` only. |
| `update` | `(id: PrimaryKeyValue, data: Partial<NewRow<T>>, options?: WriteOptions) => Promise<Row<T>>` |  | Validates and updates the given fields of one row, locking it for the transaction. Field validators run for the changed fields; `clean()` sees the stored row merged with the changes. Throws `DoesNotExistError` / `ValidationError`. |
| `updateFromInput` | `(id: PrimaryKeyValue, input: unknown, options?: WriteOptions) => Promise<Row<T>>` |  | Like `update`, for untrusted payloads. An empty payload is a `ValidationError`, as is a value for the `softDelete` field (use `delete()` and `restore()`). |
| `delete` | `(id: PrimaryKeyValue) => Promise<Row<T>>` |  | Deletes one row and returns it. Throws `DoesNotExistError`. With `softDelete`, moves the row to the trash instead (sets the field; delete signals get `soft: true`) and returns it as stored. |
| `bulkDelete` | `(target: readonly PrimaryKeyValue[] | WhereInput<T>) => Promise<number>` |  | Deletes rows by primary keys or filter, firing delete signals per row. Returns the count. With `softDelete`, moves them to the trash. |
| `withDeleted` | `() => ModelService<T>` |  | The same service, reading every row of a soft-delete model, the trash included. Throws `KNIT_E1306` for a model without `softDelete`. |
| `onlyDeleted` | `() => ModelService<T>` |  | The same service, reading only the trash of a soft-delete model. Throws `KNIT_E1306` without `softDelete`. |
| `restore` | `(id: PrimaryKeyValue) => Promise<Row<T>>` |  | Takes a soft-deleted row out of the trash and returns it. Acting as someone, the policy's `change` rule must allow it. Fires `postSave` with `restored: true`. Throws `DoesNotExistError` when the row is not in the trash, and `KNIT_E1306` without `softDelete`. |
| `hardDelete` | `(id: PrimaryKeyValue) => Promise<Row<T>>` |  | Removes a row for good, in the trash or not (delete signals get `soft: false`). Acting as someone, they need the `<app>.hard_delete_<model>` permission (superusers have it) and the policy's `delete` rule. With `history`, the row's earlier entries are deleted too and the delete is recorded without field values (`history: { purgeOnHardDelete: false }` keeps the entries). Throws `KNIT_E1306` without `softDelete`. |
| `history` | `(id: PrimaryKeyValue) => Promise<HistoryEntry[]>` |  | The change history of one row, newest first (`defineModelMeta(table, { history })`). Acting as someone, the row must be one they may see (the trash included). |
| `search` | `(q: string, options?: SearchOptions<T>) => Promise<SearchResult<T>[]>` |  | Full-text search over the model's `search` vector, best matches first (`ts_rank_cd`). `q` is read like a web search box: words, `"a phrase"`, `-without`, `or`. Respects the policy and the trash like every read. Throws `KNIT_E1307` for a model without `search`. |
| `as` | `(actor: ModelActor) => ModelService<T>` |  | The same service acting as `actor`: the model's row-level `policy` applies. Reads only see the policy's `scope` (and rows passing `view`); `update`, `delete` and `create` check the rule against the stored row (locked in the transaction) and throw a `PermissionDeniedError` (403). A row outside the scope is "not found". Superusers bypass the policy. |
| `can` | `(action: "view" | "change" | "delete", row: Row<T>) => Promise<boolean>` |  | Whether the current actor may `view`, `change` or `delete` `row` under the policy (true without an actor). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L95)

### ModelSignal

One model signal (`preSave`, `postSave`, `preDelete` or `postDelete`); use the instances on `signals`.

```ts
class ModelSignal<N extends SignalName> {
    constructor(readonly name: N);
    connect<T extends PgTable>(table: T, handler: SignalHandler<T, N>): () => void;
    disconnect<T extends PgTable>(table: T, handler: SignalHandler<T, N>): boolean;
    hasReceivers(table: PgTable): boolean;
    async send<T extends PgTable>(table: T, args: SignalArgsMap<T>[N]): Promise<void>;
}
```

`import { ModelSignal } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/signals.ts#L11)

### MultipleObjectsReturnedError

Thrown when `get()` matches more than one row.

```ts
class MultipleObjectsReturnedError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string);
}
```

`import { MultipleObjectsReturnedError } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L125)

### NewRow

Values accepted by an insert.

```ts
type NewRow<T extends PgTable> = InferInsertModel<T>;
```

`import { NewRow } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L15)

### notDeletedWhere

The condition that keeps a read to the rows `mode` asks for: `deleted_at IS NULL` (the default),
`IS NOT NULL` for the trash, nothing for `include`. `undefined` for a model without soft delete,
so it can always be ANDed in.

```ts
function notDeletedWhere(table: PgTable, mode: DeletedMode = 'exclude'): SQL | undefined;
```

`import { notDeletedWhere } from '@knit-framework/core/models'`

**Example**

```ts
const rows = await db.select().from(post).where(and(eq(post.published, true), notDeletedWhere(post)))
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/soft-delete.ts#L31)

### onCommit

Runs `callback` once the transaction `db` belongs to has committed. Outside a model
transaction it runs right away. Callbacks are awaited
in order before the write returns; errors are logged, never thrown.

Only transactions opened by `atomic()` (every `useModel` write) are tracked: if you wrap writes
in your own `db.transaction()`, callbacks run when the inner model write's savepoint is released.

```ts
async function onCommit(db: ModelDatabase, callback: CommitCallback): Promise<void>;
```

`import { onCommit } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/transaction.ts#L87)

### OrderInput

`'title'` ascending, `'-createdAt'` descending, or any SQL order expression.

```ts
type OrderInput<T extends PgTable> = FieldKey<T> | `-${FieldKey<T>}` | SQL;
```

`import { OrderInput } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L31)

### Page

One page of results, returned by `paginate`.

```ts
interface Page<TItem> {
    items: TItem[];
    total: number;
    page: number;
    perPage: number;
    pages: number;
}
```

`import { Page } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `TItem[]` |  | The rows on this page. |
| `total` | `number` |  | Rows matching the query, across every page. |
| `page` | `number` |  | This page's number (1-based). |
| `perPage` | `number` |  | Page size used. |
| `pages` | `number` |  | Number of pages (at least 1, even with no rows). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L63)

### PaginateOptions

Page selection for `paginate`.

```ts
interface PaginateOptions {
    page?: number;
    perPage?: number;
}
```

`import { PaginateOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `page?` | `number` | `1` | 1-based page number. Values below 1 become 1. |
| `perPage?` | `number` |  | Items per page (1–1000). Default: the model's `perPage` meta, else 25. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L52)

### PermissionDeniedError

Thrown when a row-level policy refuses a write (`useModel(table).as(actor)`): a 403.

```ts
class PermissionDeniedError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string, readonly action: 'change' | 'delete' | 'create' | 'restore' | 'hardDelete');
}
```

`import { PermissionDeniedError } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L112)

### PolicyContext

What a policy rule receives.

```ts
interface PolicyContext<T extends PgTable> {
    user: ModelActor['user'];
    access: AuthAccess;
    can: (permission: KnitPermissionInput) => boolean;
    organization: ActorOrganization | null;
    row?: Row<T>;
    values?: Partial<NewRow<T>>;
}
```

`import { PolicyContext } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `user` | `ModelActor['user']` |  | The signed-in user, or `null`. |
| `access` | `AuthAccess` |  | Their effective access. |
| `can` | `(permission: KnitPermissionInput) => boolean` |  | True when the actor holds `permission` (superusers hold all). |
| `organization` | `ActorOrganization | null` |  | The organization the actor acts in (the session's active one) and their role there, or `null`. |
| `row?` | `Row<T>` |  | The row the rule is about (view, change, delete). |
| `values?` | `Partial<NewRow<T>>` |  | The values about to be inserted (create). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L40)

### PolicyRule

A row rule: `'authenticated'`, a permission (`'blog.change_any_post'`), a function of the
context, or a list (any one of them allows).

```ts
type PolicyRule<T extends PgTable> = 'authenticated' | KnitPermissionInput | ((ctx: PolicyContext<T>) => MaybePromise<boolean>) | readonly PolicyRule<T>[];
```

`import { PolicyRule } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L59)

### PostSaveArgs

What a `postSave` receiver gets.

```ts
interface PostSaveArgs<T extends PgTable> {
    table: T;
    instance: Row<T>;
    created: boolean;
    existing?: Row<T>;
    restored?: boolean;
    db: ModelDatabase;
    actor: ModelActor | null;
}
```

`import { PostSaveArgs } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `T` |  | The table that was written. |
| `instance` | `Row<T>` |  | The row as stored (returned by the database). |
| `created` | `boolean` |  | `true` on create, `false` on update. |
| `existing?` | `Row<T>` |  | The row as it was before the update (`undefined` on create). |
| `restored?` | `boolean` |  | `true` when the write was `restore(id)` of a soft-deleted row. |
| `db` | `ModelDatabase` |  | The transaction the write runs in, still open. Use it for any query the receiver makes. |
| `actor` | `ModelActor | null` |  | Who is writing (see `PreSaveArgs.actor`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L225)

### PreSaveArgs

What a `preSave` receiver gets.

```ts
interface PreSaveArgs<T extends PgTable> {
    table: T;
    instance: Partial<Row<T>>;
    created: boolean;
    existing?: Row<T>;
    db: ModelDatabase;
    actor: ModelActor | null;
}
```

`import { PreSaveArgs } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `T` |  | The table being written. |
| `instance` | `Partial<Row<T>>` |  | The values about to be written. Handlers may modify them. |
| `created` | `boolean` |  | `true` on create, `false` on update. |
| `existing?` | `Row<T>` |  | The stored row, on update. |
| `db` | `ModelDatabase` |  | The transaction the write runs in. Use it for any query the receiver makes. |
| `actor` | `ModelActor | null` |  | Who is writing: the service's actor (`useModel(table).as(actor)`), else the signed-in user of the current request, else `null` (a task, a command, a seed). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L206)

### PrimaryKey

A table's primary key, returned by `primaryKeyOf`.

```ts
interface PrimaryKey {
    key: string;
    column: PgColumn;
}
```

`import { PrimaryKey } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` |  | JS property name of the column (`id`). |
| `column` | `PgColumn` |  | The Drizzle column. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/table.ts#L7)

### PrimaryKeyValue

Primary-key value.

```ts
type PrimaryKeyValue = string | number | bigint;
```

`import { PrimaryKeyValue } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L19)

### pruneHistory

> **Experimental.** May change in a minor release; the changelog says when it does.

Deletes history entries older than `keepDays` days (`knit.history.keepDays` by default). Returns
how many were deleted; 0 days keeps everything.

```ts
async function pruneHistory(db: ModelDatabase, keepDays: number = config().keepDays): Promise<number>;
```

`import { pruneHistory } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/history.ts#L285)

### purgeHistory

> **Experimental.** May change in a minor release; the changelog says when it does.

Deletes every history entry of one row of `table` and returns how many: for an erasure request on
a model without soft delete (`hardDelete()` does it by itself). Inside a model write, pass the
write's `db`.

```ts
async function purgeHistory(db: ModelDatabase, table: PgTable, objectId: string | number | bigint): Promise<number>;
```

`import { purgeHistory } from '@knit-framework/core/models'`

**Example**

```ts
await atomic(useDB(), async (tx) => {
  await useModel(tables.customer, { db: tx }).delete(id)
  await purgeHistory(tx, tables.customer, id)
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/history.ts#L273)

### ResolvedModelMeta

A table's `ModelMeta` with the names filled in from their defaults; see `getModelMeta`.

```ts
interface ResolvedModelMeta<T extends PgTable> extends ModelMeta<T> {
    verboseName: string;
    verboseNamePlural: string;
}
```

`import { ResolvedModelMeta } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `verboseName` | `string` |  | Human-readable singular name, also the label in the admin and resources. Default: the table name without its app prefix (`blog_post` -> `post`). |
| `verboseNamePlural` | `string` |  | Human-readable plural name. Default: `verboseName + 's'`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L200)

### Row

A selected row.

```ts
type Row<T extends PgTable> = InferSelectModel<T>;
```

`import { Row } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L13)

### searchIndex

> **Experimental.** May change in a minor release; the changelog says when it does.

A GIN index on a `searchVector()` column, for the table's extra config, so searches don't read
every row. Named `<table>_<column>_idx`.

```ts
function searchIndex(column: PgColumn);
```

`import { searchIndex } from '@knit-framework/core/models'`

| Parameter | Type | Description |
| --- | --- | --- |
| `column` | `PgColumn<ColumnBaseConfig<ColumnDataType, string>, {}, {}>` | The search-vector column (`t.search`). |

**Example**

```ts
export const post = pgTable('blog_post', { …, search: searchVector('search', { title: 'A' }) }, t => [searchIndex(t.search)])
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L111)

### SearchOptions

> **Experimental.** May change in a minor release; the changelog says when it does.

Options for `search()`.

```ts
interface SearchOptions<T extends PgTable> {
    where?: WhereInput<T>;
    limit?: number;
    headline?: FieldKey<T> | {
        field: FieldKey<T>;
        options?: string;
    };
}
```

`import { SearchOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `where?` | `WhereInput<T>` |  | More conditions, ANDed with the search. |
| `limit?` | `number` | `50` | Most rows to return, best matches first. |
| `headline?` | `FieldKey<T> | { field: FieldKey<T>, options?: string }` |  | Add a `headline` to each row: an excerpt of this field with the matching words in `<b>…</b>`. The field's text is HTML-escaped before it is highlighted, so the only markup in the result is the highlighting: it is safe for `v-html`. Pass `{ field, options }` for `ts_headline` options, e.g. `'MaxWords=20, MinWords=10'` (markers you set with `StartSel`/`StopSel` are output as given). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L67)

### SearchResult

> **Experimental.** May change in a minor release; the changelog says when it does.

A row returned by `search()`: the row, its `rank` (higher is better) and, when asked for, a `headline`.

```ts
type SearchResult<T extends PgTable> = Row<T> & {
    rank: number;
    headline?: string;
};
```

`import { SearchResult } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L88)

### searchVector

> **Experimental.** May change in a minor release; the changelog says when it does.

A generated `tsvector` column for full-text search, kept up to date by the database from the
listed columns: `setweight(to_tsvector(language, coalesce(column, '')), weight)` for each, joined.
Pair it with `searchIndex()` and `defineModelMeta(table, { search })`.

```ts
function searchVector(name: string, weights: Readonly<Record<string, SearchWeight>>, options: SearchVectorOptions = {});
```

`import { searchVector } from '@knit-framework/core/models'`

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

`import { SearchVectorOptions } from '@knit-framework/core/models'`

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

`import { SearchWeight } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/columns.ts#L17)

### setModelDatabase

Sets the database `useModel(table)` uses when no `{ db }` is passed. The Nitro auto-import
always uses `useDB()`; the CLI binds the database it opened. Pass a function to resolve lazily.

```ts
function setModelDatabase(db: ModelDatabase | (() => ModelDatabase) | undefined): void;
```

`import { setModelDatabase } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L103)

### SignalArgsMap

The argument type of each signal's receivers, by signal name.

```ts
interface SignalArgsMap<T extends PgTable> {
    preSave: PreSaveArgs<T>;
    postSave: PostSaveArgs<T>;
    preDelete: DeleteArgs<T>;
    postDelete: DeleteArgs<T>;
}
```

`import { SignalArgsMap } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `preSave` | `PreSaveArgs<T>` |  | Arguments of `preSave` receivers. |
| `postSave` | `PostSaveArgs<T>` |  | Arguments of `postSave` receivers. |
| `preDelete` | `DeleteArgs<T>` |  | Arguments of `preDelete` receivers. |
| `postDelete` | `DeleteArgs<T>` |  | Arguments of `postDelete` receivers. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L260)

### SignalHandler

A signal receiver for table `T` and signal `N`. It may be async; throwing rolls the write back.

```ts
type SignalHandler<T extends PgTable, N extends SignalName> = (args: SignalArgsMap<T>[N]) => MaybePromise<void>;
```

`import { SignalHandler } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L317)

### SignalName

A model signal name: `preSave`, `postSave`, `preDelete` or `postDelete`.

```ts
type SignalName = keyof SignalArgsMap<PgTable>;
```

`import { SignalName } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L314)

### signals

The model signals. Receivers connect per table, run in connection order inside the write's
transaction, and roll the write back by throwing.

```ts
const signals: { preSave: ModelSignal<"preSave">; postSave: ModelSignal<"postSave">; preDelete: ModelSignal<"preDelete">; postDelete: ModelSignal<"postDelete">; }
```

`import { signals } from '@knit-framework/core/models'`

**Example**

```ts
signals.postSave.connect(tables.post, async ({ instance, created, db }) => {
  if (created) await useModel(tables.auditEntry, { db }).create({ message: `New post ${instance.title}` })
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/signals.ts#L59)

### softDeleteColumn

A nullable `timestamp with time zone` column for `defineModelMeta(table, { softDelete })`: set
when the row is moved to the trash, `null` while it is live.

```ts
function softDeleteColumn(name = 'deleted_at');
```

`import { softDeleteColumn } from '@knit-framework/core/models'`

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

### useModel

Returns the model service for `table`: validated writes, signals and query helpers. Uses the
bound database (`useDB()` on the server, the CLI's database in `manage`) unless `options.db`
is given, e.g. a transaction.

```ts
useModel(table, options?: { db?: ModelDatabase }): ModelService<typeof table>
```

`import { useModel } from '@knit-framework/core/models'`

**Example**

```ts
const posts = useModel(tables.post)
const post = await posts.create({ title: 'Hello', slug: 'hello' })
await posts.update(post.id, { published: true })
const page = await posts.paginate({ where: { published: true } }, { page: 1, perPage: 20 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L341)

### UseModelOptions

Options for `useModel`.

```ts
interface UseModelOptions {
    db?: ModelDatabase;
    actor?: ModelActor;
    deleted?: DeletedMode;
}
```

`import { UseModelOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `db?` | `ModelDatabase` |  | Database or transaction to use. Default: the bound database (`useDB()` on the server). |
| `actor?` | `ModelActor` |  | Act as this user: the model's row-level `policy` applies (reads are scoped, writes checked). Same as `useModel(table).as(actor)`. Omitted: no policy, every row. |
| `deleted?` | `DeletedMode` |  | For a model with `softDelete`: which rows reads see, live ones (`exclude`, the default), every row (`include`, as `withDeleted()`) or the trash (`only`, as `onlyDeleted()`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L48)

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

`import { ValidationError } from '@knit-framework/core/models'`

**Example**

```ts
defineModelMeta(tables.post, {
  clean(row) {
    if (row.published && !row.body) throw new ValidationError({ body: 'Required before publishing.' })
  },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L62)

### ValidationErrorInput

What `new ValidationError(…)` accepts: a message (row-level error), a list of issues, or a
`{ field: message | messages }` record.

```ts
type ValidationErrorInput = string | readonly FieldIssue[] | Readonly<Record<string, string | readonly string[]>>;
```

`import { ValidationErrorInput } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L20)

### WhereInput

Filter: an SQL expression, a callback receiving the table's columns, or a
`{ field: value }` object (`null` -> IS NULL, array -> IN (…)), combined with AND.

```ts
type WhereInput<T extends PgTable> = SQL | ((columns: T['_']['columns']) => SQL | undefined) | {
    [K in FieldKey<T>]?: Row<T>[K] | null | readonly NonNullable<Row<T>[K]>[];
};
```

`import { WhereInput } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L25)

### WriteOptions

Options for `create`, `update` and their `FromInput` variants.

```ts
interface WriteOptions {
    fields?: readonly string[];
}
```

`import { WriteOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `fields?` | `readonly string[]` |  | Only these fields may be written; any other key in the payload is dropped before validation (the admin passes its writable fields, excluding readonly/excluded ones). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L101)

## See also

- [API reference](index.md)
