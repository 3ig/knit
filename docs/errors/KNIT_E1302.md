# KNIT_E1302: useModel() has no database

`useModel(table)` was called where no database is bound and none was passed.

## What you see

```text
useModel(): no database. Pass `{ db }`, or call setModelDatabase(db) first (the server and `manage` do this for you).
```

## Why

`useModel(table)` needs a database to read and write. Inside the server, the auto-imported `useModel` always uses `useDB()`. The `manage` CLI binds the database it opened before running commands, seeds and `shell`. Anywhere else, the database must come from you.

So this happens when you import `useModel` from `@knit-framework/core/models` and call it outside the server and `manage`: in a Vitest test with `createTestDatabase()`, in a standalone script, or in code that runs before `manage` has opened the database.

## How to fix it

Pass the database explicitly:

```ts [layers/shop/test/shop.test.ts]
import { useModel } from '@knit-framework/core/models'

const products = useModel(shopSchema.product, { db: t.db })
await products.create({ name: 'Mug', slug: 'mug', price: '9.50' })
```

Or bind it once for the whole test file:

```ts [layers/shop/test/shop.test.ts]
import { setModelDatabase } from '@knit-framework/core/models'

beforeAll(async () => {
  t = await createTestDatabase({ schema })
  setModelDatabase(t.db)
})
afterAll(() => setModelDatabase(undefined))
```

Inside a custom command or a seed, use the `db` you are given (`useModel(table, { db })`). Inside a transaction, pass the transaction (`{ db: tx }`) so the writes join it.

## See also

- [Models & data: Model service](../models.md#model-service)
- [Testing](../testing.md)
- [All error codes](index.md)
