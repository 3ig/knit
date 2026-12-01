# KNIT_E1103: Two layers export the same name from their schema

Two layers' `server/database/schema.ts` files export different values under the same name.

## What you see

```text
[knit] The project schema has 1 problem(s):
  - "post" is exported by both layer "example-blog" and layer "news": rename one of them. (KNIT_E1103: https://3ig.github.io/knit/docs/errors/KNIT_E1103)
```

You see it when the server starts, in `pnpm manage makemigrations` (which refuses to write a migration for it) and in `pnpm manage check`.

## Why

Knit merges every layer's schema exports into one object: the `tables` you use in server code, the schema Drizzle queries with and the one migrations are generated from. If two layers export `post`, only one of them would survive the merge, and the other table or relation would disappear without a trace. So Knit stops and names both layers.

Re-exporting the *same* object from another layer is fine, for example `export { user } from '@knit-framework/core/schema'`. Only two different values under one name are a problem. This applies to every export: tables, relations, enums and helpers.

## How to fix it

Rename the export in one of the layers. The SQL table name can stay the same, but if the table is also defined twice, see [KNIT_E1104](KNIT_E1104.md).

```ts [layers/news/server/database/schema.ts]
export const newsPost = pgTable('news_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
})
```

Update the imports that used the old name, then run:

```bash
pnpm manage check
```

## See also

- [Models & data](../models.md)
- [All error codes](index.md)
