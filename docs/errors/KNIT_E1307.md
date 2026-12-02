# KNIT_E1307: Full-text search isn't set up for this model

`useModel(table).search(q)`, or `find({ search })` / `paginate({ search })`, was called on a model without the `search` option.

## What you see

```text
[knit:models] search(): post has no search vector. Add a searchVector() field and `search: '<field>'` to defineModelMeta(blog_post, …).
```

## Why

Full-text search matches the text against a `tsvector` column that the database keeps up to date and ranks the matches. The model service needs to know which column that is (and its text-search language). Without it there is nothing to search, so Knit throws instead of returning every row or none.

## How to fix it

Add a search vector with an index, name it in the meta, and run `pnpm manage makemigrations`:

```ts [layers/blog/server/database/schema.ts]
import { searchIndex, searchVector } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  body: text('body').notNull().default(''),
  search: searchVector('search', { title: 'A', body: 'B' }),
}, t => [searchIndex(t.search)])

defineModelMeta(post, { search: 'search' })
```

For a simple "contains" filter without a vector, use a condition instead: `find({ where: t => ilike(t.title, '%mug%') })`.

## See also

- [Models & data: Search](../models.md#search)
- [All error codes](index.md)
