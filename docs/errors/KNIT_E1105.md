# KNIT_E1105: A table name doesn't start with its app label

A table's SQL name doesn't begin with the app label of the layer that defines it.

## What you see

```text
[knit] The project schema has 1 problem(s):
  - Table "products" (layer "shop") must be named "shop_<model>": Knit derives the app of its permissions and admin group from that prefix. Rename the table, or set `knit: { app: '<prefix>' }` in the layer's nuxt.config.ts. (KNIT_E1105: https://3ig.github.io/knit/docs/errors/KNIT_E1105)
```

You see it when the server starts, in `pnpm manage makemigrations` and in `pnpm manage check`.

## Why

Knit names a model's permissions and admin group after the start of its table name: `shop_product` gives `shop.add_product`, `shop.change_product` and a "Shop" group. So every table must be named `<label>_<model>`, where the label is the layer's `knit: { app }` or its name in snake_case. A table named `products`, or `shop_` with nothing after it, has no app to belong to.

## How to fix it

Rename the SQL table (the first argument of `pgTable`); the export name can stay:

```ts [layers/shop/server/database/schema.ts]
export const product = pgTable('shop_product', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
})
```

Then create a migration. If drizzle-kit asks whether the table was renamed, answer yes to keep the data:

```bash
pnpm manage makemigrations
```

If the prefix is right but the label is not (for example the layer is `shop-admin` and the tables are `shop_*`), set the label instead:

```ts [layers/shop-admin/nuxt.config.ts]
export default defineNuxtConfig({
  knit: { app: 'shop' },
})
```

## See also

- [Getting started: your first app](../getting-started.md#your-first-app)
- [Groups & permissions](../auth.md#groups-permissions)
- [All error codes](index.md)
