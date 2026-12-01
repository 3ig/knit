# KNIT_E2006: The app has no matching model

`pnpm manage generate` needs a model from the app's schema, and it can't find the one to use.

## What you see

One of:

```text
App "shop" has several models. Pass --table with one of: shopItem, shopOrder.
```

```text
layers/shop/server/database/schema.ts has no table exported as "orders". Tables: shopItem, shopOrder.
```

```text
layers/shop/server/database/schema.ts exports no tables yet. Add a `pgTable(...)` first.
```

```text
App "shop" has no models: layers/shop/server/database/schema.ts was not found, or the app is missing from `extends` in the app's nuxt.config.ts.
```

## Why

`generate resource`, `generate test` and `generate page --table` build their file from one model: its columns, primary key and permissions. The command imports the app's `server/database/schema.ts` and picks the table named by `--table`. Without `--table` it picks the app's only table. `--table` takes the **export name** from `schema.ts` (`shopOrder`), not the SQL table name (`shop_order`) or the file name you are generating.

## How to fix it

Pass the export name of the table:

```bash
pnpm manage generate resource shop orders --table shopOrder
```

If the app has no tables yet, add one to its schema first, then generate:

```ts [layers/shop/server/database/schema.ts]
import { pgTable, serial, varchar } from 'drizzle-orm/pg-core'

export const shopOrder = pgTable('shop_order', {
  id: serial('id').primaryKey(),
  reference: varchar('reference', { length: 40 }).notNull(),
})
```

If the schema file exists but isn't found, check that the app is in `extends` (`pnpm manage check` reports it).

## See also

- [`generate`](../cli.md#generate)
- [Models](../models.md)
- [All error codes](index.md)
