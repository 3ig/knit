# KNIT_E1301: A table needs a single-column primary key

The model service, the admin or a resource was used with a table that has no primary key, a composite one, or more than one.

## What you see

```text
[knit:models] Table "shop_order_line" needs exactly one single-column primary key, e.g. `id: serial('id').primaryKey()`. Composite keys are not supported: add an id column and a unique index instead.
```

From the admin or a resource:

```text
[knit:admin] "shop_order_line" needs exactly one single-column primary key.
[knit:resources] "order-lines" needs a single-column primary key.
```

## Why

`useModel()`, the admin and resources address one row by one value: `get(id)`, `/admin/<slug>/<id>`, `/api/r/<slug>/<id>`. That needs exactly one column marked `.primaryKey()`. A table with `primaryKey({ columns: [...] })` over several columns, or with no key at all, has no single value to use, so Knit stops when the table is first used this way.

Drizzle and migrations accept such tables. You only hit this error once the table is used through `useModel()`, registered in the admin or exposed as a resource.

## How to fix it

Add an `id` primary key and keep the uniqueness of the old key columns with a unique index:

```ts [layers/shop/server/database/schema.ts]
import { integer, pgTable, serial, uniqueIndex } from 'drizzle-orm/pg-core'

export const orderLine = pgTable(
  'shop_order_line',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id').notNull().references(() => order.id, { onDelete: 'cascade' }),
    productId: integer('product_id').notNull().references(() => product.id),
  },
  t => [uniqueIndex('shop_order_line_order_product_idx').on(t.orderId, t.productId)],
)
```

Then create and apply the migration:

```bash
pnpm manage makemigrations
pnpm manage migrate
```

A join table you only edit through the admin's `manyToMany` doesn't need to be registered itself.

## See also

- [Models & data](../models.md#model-service)
- [All error codes](index.md)
