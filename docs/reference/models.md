# Models

The model service (`useModel`), model metadata, validation errors and signals. For concepts and examples, read the [guide](../models.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/models`

### allRules

Row rule: every rule allows.

```ts
function allRules<T extends PgTable>(...rules: PolicyRule<T>[]): (ctx: PolicyContext<T>) => Promise<boolean>;
```

`import { allRules } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L109)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L79)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L94)

### columnsOf

JS key -> column for every column of the table.

```ts
function columnsOf(table: PgTable): Record<string, PgColumn>;
```

`import { columnsOf } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/table.ts#L32)

### CommitCallback

A function deferred with `onCommit`, run once the transaction commits.

```ts
type CommitCallback = () => void | Promise<void>;
```

`import { CommitCallback } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/transaction.ts#L13)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L44)

### DeleteArgs

What a `preDelete` or `postDelete` receiver gets.

```ts
interface DeleteArgs<T extends PgTable> {
    table: T;
    instance: Row<T>;
    db: ModelDatabase;
}
```

`import { DeleteArgs } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `T` |  | The table the row belongs to. |
| `instance` | `Row<T>` |  | The row being deleted, as it was stored. |
| `db` | `ModelDatabase` |  | The transaction the delete runs in. Use it for any query the receiver makes. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L164)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L86)

### FindOptions

Query options for `find`, `filter`, `first` and `paginate`.

```ts
interface FindOptions<T extends PgTable> {
    where?: WhereInput<T>;
    orderBy?: OrderInput<T> | readonly OrderInput<T>[];
    limit?: number;
    offset?: number;
}
```

`import { FindOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `where?` | `WhereInput<T>` |  | Rows to match. Omitted: every row. |
| `orderBy?` | `OrderInput<T> | readonly OrderInput<T>[]` |  | Sort order, one entry or several. Defaults to the model's `ordering` meta. |
| `limit?` | `number` |  | Most rows to return. Omitted: no limit. |
| `offset?` | `number` |  | Rows to skip before the first one returned. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L34)

### getModelMeta

The table's meta with defaults filled in.

```ts
function getModelMeta<T extends PgTable>(table: T): ResolvedModelMeta<T>;
```

`import { getModelMeta } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L54)

### inAtomicBlock

True while `db` is a transaction opened by `atomic()`.

```ts
function inAtomicBlock(db: ModelDatabase): boolean;
```

`import { inAtomicBlock } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/transaction.ts#L94)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L104)

### MaybePromise

A value, or a promise of one.

```ts
type MaybePromise<T> = T | Promise<T>;
```

`import { MaybePromise } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L80)

### ModelActor

Who is acting: the signed-in user (or `null`) and what they may do.

```ts
interface ModelActor {
    user: {
        id: string;
        [key: string]: unknown;
    } | null;
    access: AuthAccess;
}
```

`import { ModelActor } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `user` | `{ id: string, [key: string]: unknown } | null` |  | The signed-in user, or `null` for an anonymous request. |
| `access` | `AuthAccess` |  | Their effective access (superuser, staff, permissions). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L15)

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
    perPage?: number;
    validators?: {
        [K in FieldKey<T>]?: readonly FieldValidator<T, K>[];
    };
    clean?: (row: Partial<Row<T>>, context: CleanContext<T>) => MaybePromise<Partial<NewRow<T>> | undefined | void>;
    policy?: ModelPolicy<T>;
}
```

`import { ModelMeta } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `verboseName?` | `string` |  | Human-readable singular name. Default: the table name without its app prefix (`blog_post` -> `post`). |
| `verboseNamePlural?` | `string` |  | Human-readable plural name. Default: `verboseName + 's'`. |
| `ordering?` | `readonly (FieldKey<T> | '-${FieldKey<T>}')[]` |  | Default order for `find`/`paginate`, e.g. `['-createdAt']`. |
| `perPage?` | `number` |  | Default page size for `paginate`. |
| `validators?` | `{ [K in FieldKey<T>]?: readonly FieldValidator<T, K>[] }` |  | Per-field validators, run on create (every listed field) and update (changed fields). |
| `clean?` | `(row: Partial<Row<T>>, context: CleanContext<T>) => MaybePromise<Partial<NewRow<T>> | undefined | void>` |  | Model-wide validation, run after field validation on every create/update. On update, `row` is the stored row merged with the changes. Throw a `ValidationError` to reject, mutate `row` or return changes to normalise values. |
| `policy?` | `ModelPolicy<T>` |  | Row-level permissions: which rows a user may see, change, delete or create. Respected by the admin, resources and realtime broadcasts, and by `useModel(table).as(actor)`. See docs/permissions.md. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L107)

### modelNameOf

`blog_post` -> `post`, `auth_user` -> `user`, `item` -> `item`.

```ts
function modelNameOf(table: PgTable): string;
```

`import { modelNameOf } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/table.ts#L57)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L47)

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
    create(data: NewRow<T>, options?: WriteOptions): Promise<Row<T>>;
    createFromInput(input: unknown, options?: WriteOptions): Promise<Row<T>>;
    update(id: PrimaryKeyValue, data: Partial<NewRow<T>>, options?: WriteOptions): Promise<Row<T>>;
    updateFromInput(id: PrimaryKeyValue, input: unknown, options?: WriteOptions): Promise<Row<T>>;
    delete(id: PrimaryKeyValue): Promise<Row<T>>;
    bulkDelete(target: readonly PrimaryKeyValue[] | WhereInput<T>): Promise<number>;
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
| `create` | `(data: NewRow<T>, options?: WriteOptions) => Promise<Row<T>>` |  | Validates and inserts a row, firing `preSave` / `postSave`. Throws `ValidationError` with field-level issues (unique, foreign-key and not-null violations included). |
| `createFromInput` | `(input: unknown, options?: WriteOptions) => Promise<Row<T>>` |  | Like `create`, for untrusted payloads (request bodies, fixtures): strings are coerced. |
| `update` | `(id: PrimaryKeyValue, data: Partial<NewRow<T>>, options?: WriteOptions) => Promise<Row<T>>` |  | Validates and updates the given fields of one row, locking it for the transaction. Field validators run for the changed fields; `clean()` sees the stored row merged with the changes. Throws `DoesNotExistError` / `ValidationError`. |
| `updateFromInput` | `(id: PrimaryKeyValue, input: unknown, options?: WriteOptions) => Promise<Row<T>>` |  | Like `update`, for untrusted payloads. An empty payload is a `ValidationError`. |
| `delete` | `(id: PrimaryKeyValue) => Promise<Row<T>>` |  | Deletes one row and returns it. Throws `DoesNotExistError`. |
| `bulkDelete` | `(target: readonly PrimaryKeyValue[] | WhereInput<T>) => Promise<number>` |  | Deletes rows by primary keys or filter, firing delete signals per row. Returns the count. |
| `as` | `(actor: ModelActor) => ModelService<T>` |  | The same service acting as `actor`: the model's row-level `policy` applies. Reads only see the policy's `scope` (and rows passing `view`); `update`, `delete` and `create` check the rule against the stored row (locked in the transaction) and throw a `PermissionDeniedError` (403). A row outside the scope is "not found". Superusers bypass the policy. |
| `can` | `(action: "view" | "change" | "delete", row: Row<T>) => Promise<boolean>` |  | Whether the current actor may `view`, `change` or `delete` `row` under the policy (true without an actor). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L53)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L124)

### NewRow

Values accepted by an insert.

```ts
type NewRow<T extends PgTable> = InferInsertModel<T>;
```

`import { NewRow } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L15)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L57)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L46)

### PermissionDeniedError

Thrown when a row-level policy refuses a write (`useModel(table).as(actor)`): a 403.

```ts
class PermissionDeniedError extends ModelError {
    readonly statusCode;
    readonly statusMessage: string;
    constructor(readonly model: string, readonly action: 'change' | 'delete' | 'create');
}
```

`import { PermissionDeniedError } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/errors.ts#L112)

### policyApplies

True when the policy applies to `actor` (anyone but a superuser).

```ts
function policyApplies(policy: ModelPolicy<PgTable> | undefined, actor: ModelActor | undefined): policy is ModelPolicy<PgTable>;
```

`import { policyApplies } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L93)

### policyContext

The policy context for `actor`, about `row` or `values`.

```ts
function policyContext<T extends PgTable>(actor: ModelActor, extra: {
    row?: Row<T>;
    values?: Partial<NewRow<T>>;
} = {}): PolicyContext<T>;
```

`import { policyContext } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L69)

### PolicyContext

What a policy rule receives.

```ts
interface PolicyContext<T extends PgTable> {
    user: ModelActor['user'];
    access: AuthAccess;
    can: (permission: KnitPermissionInput) => boolean;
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
| `row?` | `Row<T>` |  | The row the rule is about (view, change, delete). |
| `values?` | `Partial<NewRow<T>>` |  | The values about to be inserted (create). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L23)

### PolicyRule

A row rule: `'authenticated'`, a permission (`'blog.change_any_post'`), a function of the
context, or a list (any one of them allows).

```ts
type PolicyRule<T extends PgTable> = 'authenticated' | KnitPermissionInput | ((ctx: PolicyContext<T>) => MaybePromise<boolean>) | readonly PolicyRule<T>[];
```

`import { PolicyRule } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/policy.ts#L40)

### PostSaveArgs

What a `postSave` receiver gets.

```ts
interface PostSaveArgs<T extends PgTable> {
    table: T;
    instance: Row<T>;
    created: boolean;
    db: ModelDatabase;
}
```

`import { PostSaveArgs } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `table` | `T` |  | The table that was written. |
| `instance` | `Row<T>` |  | The row as stored (returned by the database). |
| `created` | `boolean` |  | `true` on create, `false` on update. |
| `db` | `ModelDatabase` |  | The transaction the write runs in, still open. Use it for any query the receiver makes. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L152)

### PreSaveArgs

What a `preSave` receiver gets.

```ts
interface PreSaveArgs<T extends PgTable> {
    table: T;
    instance: Partial<Row<T>>;
    created: boolean;
    existing?: Row<T>;
    db: ModelDatabase;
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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L138)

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

### primaryKeyOf

The table's single-column primary key (Knit requires exactly one, like the admin).

```ts
function primaryKeyOf(table: PgTable): PrimaryKey;
```

`import { primaryKeyOf } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/table.ts#L17)

### PrimaryKeyValue

Primary-key value.

```ts
type PrimaryKeyValue = string | number | bigint;
```

`import { PrimaryKeyValue } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L19)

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
| `verboseName` | `string` |  | Human-readable singular name. Default: the table name without its app prefix (`blog_post` -> `post`). |
| `verboseNamePlural` | `string` |  | Human-readable plural name. Default: `verboseName + 's'`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L132)

### Row

A selected row.

```ts
type Row<T extends PgTable> = InferSelectModel<T>;
```

`import { Row } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L13)

### setModelDatabase

Sets the database `useModel(table)` uses when no `{ db }` is passed. The Nitro auto-import
always uses `useDB()`; the CLI binds the database it opened. Pass a function to resolve lazily.

```ts
function setModelDatabase(db: ModelDatabase | (() => ModelDatabase) | undefined): void;
```

`import { setModelDatabase } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/registry.ts#L64)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L174)

### SignalHandler

A signal receiver for table `T` and signal `N`. It may be async; throwing rolls the write back.

```ts
type SignalHandler<T extends PgTable, N extends SignalName> = (args: SignalArgsMap<T>[N]) => MaybePromise<void>;
```

`import { SignalHandler } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L189)

### SignalName

A model signal name: `preSave`, `postSave`, `preDelete` or `postDelete`.

```ts
type SignalName = keyof SignalArgsMap<PgTable>;
```

`import { SignalName } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L186)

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

### sortByDependencies

Orders tables so that referenced tables come before the tables referencing them
(self-references are ignored). Used by `loaddata`, `dumpdata` and `flush`.

```ts
function sortByDependencies(tables: readonly PgTable[]): PgTable[];
```

`import { sortByDependencies } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/table.ts#L67)

### tablesOf

Every Drizzle pg table in a (merged) schema module, keyed by export name.

```ts
function tablesOf(schema: Record<string, unknown>): Record<string, PgTable>;
```

`import { tablesOf } from '@knit-framework/core/models'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/table.ts#L50)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L223)

### UseModelOptions

Options for `useModel`.

```ts
interface UseModelOptions {
    db?: ModelDatabase;
    actor?: ModelActor;
}
```

`import { UseModelOptions } from '@knit-framework/core/models'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `db?` | `ModelDatabase` |  | Database or transaction to use. Default: the bound database (`useDB()` on the server). |
| `actor?` | `ModelActor` |  | Act as this user: the model's row-level `policy` applies (reads are scoped, writes checked). Same as `useModel(table).as(actor)`. Omitted: no policy, every row. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/service.ts#L38)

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

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/models/types.ts#L71)

## See also

- [API reference](index.md)
