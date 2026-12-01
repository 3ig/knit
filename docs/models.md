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
| Signals | `preSave` (`instance` = values about to be written, mutable), `postSave` (the stored row), `preDelete`, `postDelete`. Each gets `{ table, instance, created, db }`; `connect()` returns a disconnect function |
| `onCommit(db, fn)`, `atomic(db, fn)` | Transaction helpers. `atomic(db, fn)` runs `fn` in a transaction that model writes join. From a receiver, `onCommit(db, …)` defers work until the outermost model write commits (dropped on rollback); see [Realtime](realtime.md#broadcasting-model-writes) |

On update, field validators run for the fields being changed and `clean()` sees the whole merged row. Outside Nitro
(seeds, custom commands, `manage shell`), import from `@knit-framework/core/models`. `manage` binds its database, so
`useModel(table)` works there too; inside a command or seed you can also pass `{ db }` explicitly.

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
