# KNIT_E1104: A table is defined twice

Two `pgTable()` calls in the project use the same SQL table name.

## What you see

```text
[knit] The project schema has 1 problem(s):
  - Table "blog_post" is defined twice (layers "example-blog" and "news"). (KNIT_E1104: https://3ig.github.io/knit/docs/errors/KNIT_E1104)
```

You see it when the server starts, in `pnpm manage makemigrations` and in `pnpm manage check`.

## Why

Every layer's schema is merged into one. A SQL table name can belong to only one table definition: two definitions of `blog_post`, even with the same columns, would give migrations two different ideas of what the table looks like, and queries would use whichever one won the merge. So Knit stops and names both layers.

Usually a table was copied into another layer instead of imported, or the same `pgTable()` call appears twice after a merge.

## How to fix it

If the second layer only needs to use the table, import it instead of defining it again:

```ts [layers/news/server/database/schema.ts]
import { post } from '../../../example-blog/server/database/schema'

export const featured = pgTable('news_featured', {
  id: serial('id').primaryKey(),
  postId: integer('post_id').notNull().references(() => post.id),
})
```

Tables from Knit itself come from `@knit-framework/core/schema` (for example `user`).

If both layers really need their own table, give one of them a different SQL name, starting with its layer's app label, and create a migration:

```bash
pnpm manage makemigrations
pnpm manage check
```

## See also

- [Models & data](../models.md)
- [All error codes](index.md)
