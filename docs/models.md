# Models & data

Tables, migrations, the `useModel` service, validation, signals and database backends.

## Model service

`useModel(table)` is Knit's `Model.objects` plus `save()` / `delete()` / `full_clean()`. Every write is validated
(drizzle-zod from the table, then your field validators and `clean()`), fires signals, and runs in a transaction.

```ts
// layers/shop/server/database/schema.ts (below the tables; the server and `manage` both load this file)
import { defineModelMeta, signals, ValidationError } from '@knit-framework/core/models'

defineModelMeta(product, {
  verboseName: 'product',            // default: table name without the app prefix
  verboseNamePlural: 'products',
  ordering: ['-createdAt'],          // default order for find() / paginate()
  searchFields: ['name', 'sku'],     // what the admin search box and a resource's ?q= match
  validators: {
    slug: [v => (v !== undefined && !/^[a-z0-9-]+$/.test(v) ? 'Lowercase letters, digits and hyphens.' : undefined)],
  },
  clean(row) {                       // whole-row rules; on update `row` is the stored row + changes
    if (row.inStock && Number(row.price) <= 0) throw new ValidationError({ price: 'Must be positive.' })
    // return { field: value } to normalise values before saving
  },
})

signals.postSave.connect(product, async ({ instance, created, db }) => {
  // runs inside the write's transaction: use `db`, and throw to roll the write back
})
```

The names, `ordering` and `searchFields` are the defaults everywhere the model shows up: `useModel`, the
[admin](admin.md) and every [resource](resources.md). Say them once here; `registerAdminModel` and
`defineResource` take the same options when one place needs something different (`searchFields: []` turns
its search off). The admin and resources skip fields they hide.

```ts
// any server route: useModel, signals and ValidationError are auto-imported
const products = useModel(tables.product)

await products.create({ name: 'Mug', slug: 'mug', price: '9.50' })   // → row, or throws ValidationError
await products.createFromInput(await readBody(event))                 // untrusted JSON: strings coerced
await products.update(id, { inStock: false })
await products.get(id)                       // or get({ slug: 'mug' }); throws DoesNotExistError (404)
await products.first({ where: { inStock: true } })
await products.find({ where: { inStock: true }, orderBy: ['-price', 'name'], limit: 10 })
await products.filter({ where: t => ilike(t.name, '%mug%') })   // SQL or a callback (ilike from drizzle-orm)
await products.count({ inStock: true }); await products.exists({ slug: 'mug' })
await products.paginate({ where: { inStock: true } }, { page: 2, perPage: 20 })
// → { items, total, page, perPage, pages }
await products.delete(id); await products.bulkDelete([1, 2, 3]); await products.bulkDelete({ inStock: false })
```

| API | Notes |
| --- | --- |
| `where` | `{ field: value }` (AND; `null` → `IS NULL`, array → `IN`), a Drizzle `SQL`, or `(columns) => SQL` |
| `orderBy` | `'field'`, `'-field'` (descending) or `SQL`, single or array. Default: the `ordering` meta |
| `ValidationError` | `issues: { path, message }[]` (`path` is the field key, `''` for row-level). Unique, foreign-key and not-null violations become field issues too. Thrown from a route it becomes a **422** with `data.issues`, the same shape as the admin API |
| `DoesNotExistError` / `MultipleObjectsReturnedError` | 404 / 409 when thrown from a route |
| `{ fields: [...] }` | Write option: only these keys may be written (others are dropped), like the admin's readonly handling |
| `useModel(table, { db: tx })` | Run inside your own transaction |
| Signals | `preSave` (`instance` = values about to be written, mutable), `postSave` (the stored row; `existing` = the row before an update, `restored` after `restore()`), `preDelete`, `postDelete` (`soft: true` for a move to the trash). Each gets `{ table, instance, db, actor }` (`actor`: the service's `.as()` user, else the signed-in user of the current request, else `null`); `connect()` returns a disconnect function |
| `onCommit(db, fn)`, `atomic(db, fn)` | Transaction helpers. `atomic(db, fn)` runs `fn` in a transaction that model writes join. From a receiver, `onCommit(db, …)` defers work until the outermost model write commits (dropped on rollback); see [Realtime](realtime.md#broadcasting-model-writes) |

On update, field validators run for the fields being changed and `clean()` sees the whole merged row. Outside Nitro
(seeds, custom commands, `manage shell`), import from `@knit-framework/core/models`. `manage` binds its database, so
`useModel(table)` works there too; inside a command or seed you can also pass `{ db }` explicitly.

### Pages without a count

`paginate()` runs the query twice: once for the rows, once to count them. On a large table, or for a "load more" list, use `paginateCursor()`: it returns the rows after a cursor and counts nothing.

```ts
const posts = useModel(post)

const first = await posts.paginateCursor({ where: { published: true }, orderBy: ['-publishedAt'] }, { perPage: 20 })
// { items, next, perPage }: `next` is a string, or null on the last page
const second = await posts.paginateCursor({ where: { published: true }, orderBy: ['-publishedAt'] }, { after: first.next, perPage: 20 })
```

Pass the same `where`, `search` and `orderBy` for every page. Rows are ordered by `orderBy` (the model's `ordering` when you give none), then by the primary key, so ties never skip or repeat a row; columns that can be null are handled. The cursor is a string you can hand to a client. A cursor that was changed, or made for another order, throws `InvalidCursorError` (status 400). `orderBy` must name columns: a raw `sql` term cannot be turned into a cursor, and with `search` the rows come in `orderBy` order, not by best match. Soft delete and row-level policies (`.as(event)`) apply as in every other read.

## Soft delete

With `softDelete`, deleting a row moves it to a trash instead of removing it: Knit sets a timestamp, and every read
leaves the row out until it is restored.

```ts
// layers/blog/server/database/schema.ts
import { softDeleteColumn } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 220 }).notNull(),
  deletedAt: softDeleteColumn(),          // timestamp with time zone, nullable: `deleted_at`
}, t => [
  // Unique among live rows only, so a post in the trash doesn't block its slug.
  uniqueIndex('blog_post_slug_live_idx').on(t.slug).where(sql`deleted_at is null`),
])

defineModelMeta(post, { softDelete: 'deletedAt' })
```

```ts
const posts = useModel(tables.post)
await posts.delete(id)                 // sets deletedAt; delete signals get `soft: true`
await posts.bulkDelete([1, 2])         // the same, per row
await posts.find()                     // live rows only (get, count, exists, paginate, search too)
await posts.withDeleted().get(id)      // every row, the trash included
await posts.onlyDeleted().find()       // the trash
await posts.restore(id)                // clears deletedAt; postSave gets `restored: true`
await posts.hardDelete(id)             // removes the row for good, in the trash or not
```

| Behaviour | Notes |
| --- | --- |
| Reads | Every `useModel` read, the admin (lists, counts, exports, choices, forms, actions) and resources leave rows in the trash out. In your own `useDB()` queries, AND in `notDeletedWhere(table)` (auto-imported; `notDeletedWhere(table, 'only')` for the trash) |
| `update()` / `delete()` | Only reach live rows: a row in the trash is "not found" (404) until restored |
| The `softDelete` field | Set by `delete()` and cleared by `restore()` only. `create()`, `update()` and their `…FromInput()` forms refuse a value for it with a `ValidationError` (422) on that field, so a write can't trash or restore a row past the policy's rules, the signals and the history. `null` is accepted |
| `restore(id)` | Acting as someone, the policy's `change` rule must allow it. A unique value taken in the meantime is a `ValidationError` on that field |
| `hardDelete(id)` | Acting as someone, needs `<app>.hard_delete_<model>` (created at startup for every soft-delete model in the admin; superusers have it) and the policy's `delete` rule. Plain `useModel(table)` (tasks, commands) may always. With `history`, it also erases the row's [history](#erasing-a-rows-history) |
| Admin | **Trash** switch on the list (`?deleted=only`): **Restore** (needs `change`) and **Delete permanently** (needs `delete` and `hard_delete_<model>`, with a confirmation). See [Admin](admin.md#trash) |
| Resources | Rows in the trash are never listed or retrievable (404); `DELETE` moves the row to the trash |
| Realtime | `broadcastModel` publishes `deleted` when a row moves to the trash and `created` when it is restored |
| Unique constraints | A plain unique constraint still counts rows in the trash; `manage check` warns about it. Use a partial unique index as above |

`withDeleted()`, `onlyDeleted()`, `restore()` and `hardDelete()` on a model without `softDelete` throw
[`KNIT_E1306`](errors/KNIT_E1306.md); a `softDelete` that doesn't name a nullable timestamp column throws
[`KNIT_E1305`](errors/KNIT_E1305.md).

## Change history

With `history`, every create, update, delete, soft delete and restore made through `useModel` is recorded in the core
table `knit_history`, field by field, inside the write's transaction: a write that rolls back leaves no entry.

```ts
defineModelMeta(post, { history: true })
defineModelMeta(customer, { history: { exclude: ['notes'] } })   // never record these fields
defineModelMeta(invoice, { history: { purgeOnHardDelete: false } })   // keep the entries of rows deleted for good
```

```ts
const entries = await useModel(tables.post).history(id)
// [{ id, time, table: 'blog_post', objectId: '42', action: 'update', userId, requestId,
//    changes: { title: ['Old title', 'New title'] } }, …]   newest first
```

| Detail | Notes |
| --- | --- |
| `action` | `create`, `update`, `delete`, `soft_delete` or `restore`. An update that changes nothing records nothing |
| `changes` | `{ field: [before, after] }` as JSON (dates as ISO strings). A create has `null` befores. A delete on a model without `softDelete` records every field's last value; `hardDelete()` records no fields (see [below](#erasing-a-rows-history)) |
| Who | The service's actor (`useModel(table).as(actor)`), else the signed-in user of the request (once the request has resolved its session: admin, resources, `requestActor()`), else `null` (tasks, commands, seeds). `requestId` is the request's `x-request-id` |
| Impersonation | While an admin impersonates a user, `userId` is the admin (who really made the change) and `impersonatedUserId` is the user they were signed in as. The policy still applies as that user |
| Actors that aren't users | An actor whose id is not a row of `auth_user` (a service actor you build yourself) doesn't fail the write: the entry has `userId: null` and the id in `actorId` |
| Redaction | `exclude`d fields are left out. Fields whose names look secret (`password`, `token`, `secret`, `apiKey`, `hash`, …) are recorded as changed with the value `'[redacted]'`; in JSON fields the same goes for keys with such names, at any depth (`{ smtp: { password: '[redacted]' } }`). File fields keep only their storage key. Generated columns and `$onUpdate` columns (`updatedAt`) are not recorded |
| Reading | `history(id)` acting as someone needs a row they may see (the trash included). The admin's **History** page shows these changes merged with its own entries, without the fields the model's admin registration `exclude`s. **History entries** (under Administration) lists the raw entries read-only: staff see those of models they may view that have no row-level policy for them and whose admin shows every recorded field; superusers see all. Once a row is deleted, its History page answers 404 to staff whom the model's policy limits to some rows (`scope` or `view`) |
| Keeping | Forever by default. `NUXT_KNIT_HISTORY_KEEP_DAYS=365` makes the daily core task `knit.prune-history` delete older entries ([settings](configuration.md)) |

Raw `useDB()` writes (and admin actions that write with the `db` they're given) don't fire signals, so they aren't
recorded. Write through `useModel` to keep the history complete.

### Erasing a row's history

History holds field values, so deleting a row for good has to reach it too (an erasure request, say).

| Delete | What happens to the history |
| --- | --- |
| `delete()` on a soft-delete model | The row moves to the trash and its history stays, with a `soft_delete` entry |
| `hardDelete()` (the admin's **Delete permanently**) | The row's earlier entries are deleted, in the same transaction. One `delete` entry is recorded: who, when and which id, with no field values. `history: { purgeOnHardDelete: false }` keeps the earlier entries |
| `delete()` on a model without `softDelete` | A `delete` entry with every field's last value, and the earlier entries stay. Call `purgeHistory()` to erase them |

```ts
import { atomic, purgeHistory, useModel } from '@knit-framework/core/models'

await atomic(useDB(), async (tx) => {
  await useModel(tables.customer, { db: tx }).delete(id)
  await purgeHistory(tx, tables.customer, id)     // every entry of that row; returns how many
})
```

`NUXT_KNIT_HISTORY_KEEP_DAYS` limits how long entries are kept at all.

## Search

Full-text search uses a generated `tsvector` column that the database keeps up to date, a GIN index, and ranked
queries:

```ts
// layers/blog/server/database/schema.ts
import { searchIndex, searchVector } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  body: text('body').notNull().default(''),
  // SQL column names with a weight: A counts most, D least. `language` defaults to 'english'.
  search: searchVector('search', { title: 'A', body: 'B' }, { language: 'english' }),
}, t => [searchIndex(t.search)])

defineModelMeta(post, { search: 'search' })
```

```ts
const posts = useModel(tables.post)
await posts.search('nuxt layers')                       // best matches first, each with a `rank`
await posts.search('"model service" -draft', { where: { published: true }, limit: 10, headline: 'body' })
// headline: an excerpt of `body` with the matching words in <b>…</b>
await posts.find({ search: 'layers', where: { published: true } })   // ranked unless you pass orderBy
await posts.paginate({ search: 'layers' }, { page: 2 })
```

The `headline` is safe for `v-html`: the field's text is HTML-escaped before the matches are marked, so `<b>` and
`</b>` are the only tags in it (`<script>` in a body arrives as `&lt;script&gt;`). Equal ranks are ordered by primary
key, so `find({ search })` and the pages of `paginate()` come back in the same order every time.

The query is read like a web search box (`websearch_to_tsquery`): plain words must all match (stemmed, so `layer`
finds "layers"), `"quoted phrases"` match in order, `-word` excludes, `or` gives alternatives. Results are ordered by
`ts_rank_cd`. Searches respect the policy and the trash like every read.

In the admin, the list's search box matches the vector (and any `searchFields` value containing the text, so
partial words still find something); without a column sort, the best matches come first. A [resource](resources.md)
with `searchFields` does the same for `?q=`. The search column is hidden from the admin and from resources.

The vector is only used where every column it indexes is shown: an admin registration that `exclude`s one of them, or
a resource whose `fields` leave one out, searches its `searchFields` alone. Otherwise a match would tell what the
hidden field contains.

The text-search configuration decides stemming and stop words (`english`, `german`, `spanish`, `simple`, …). PGlite and
Postgres ship the same ones. `search()` on a model without `search` throws [`KNIT_E1307`](errors/KNIT_E1307.md).

## Databases

PGlite (embedded Postgres, one process at a time) is the default and needs no setup. For production, or to run
several processes at once, point Knit at a Postgres server:

```bash
DATABASE_URL=postgres://knit:secret@localhost:5432/knit pnpm manage migrate
DATABASE_URL=postgres://knit:secret@localhost:5432/knit pnpm dev
```

The same migrations, model service and commands work on both. The lock file applies only to PGlite. The URL is read at
runtime (put it in `apps/web/.env` or the server's environment). The generated drizzle-kit config also reads it from the
environment, so the password is never written to disk.

The project app is configured in the root `package.json`:

```json
"knit": { "app": "apps/web", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

## Fixtures, seeds and shells

See [`manage` CLI](cli.md): `dumpdata` / `loaddata` / `flush`, [seeds](cli.md#seeds), `shell` (a REPL with `db`, tables and `useModel`) and `dbshell`.

## See also

- [Admin](admin.md)
- [`manage` CLI](cli.md)
- [Testing](testing.md)
- [Files](files.md) (`fileColumn`)
