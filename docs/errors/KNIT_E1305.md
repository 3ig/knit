# KNIT_E1305: A model option names a missing or unsuitable column

`defineModelMeta(table, { softDelete })` or `{ search }` names a field the table doesn't have, or one of the wrong kind; or `searchVector()` was given something it can't index.

## What you see

```text
[knit:models] softDelete of post names "deleted", which is not a column. Fields: id, title, slug, body, deletedAt.
[knit:models] softDelete of post: "publishedAt" must be a nullable timestamp column, e.g. `deletedAt: softDeleteColumn()`.
[knit:models] search of post: "body" must be a column made with searchVector(), e.g. `search: searchVector('search', { title: 'A', body: 'B' })`.
searchVector('search'): "title || body" is not a column name. Use the SQL column names (title, body), not expressions.
```

## Why

Soft delete marks a row as deleted by setting a timestamp, and treats `NULL` as "not deleted": the field has to be a timestamp that can be `NULL`. Full-text search reads a generated `tsvector` column that the database keeps up to date: the field has to be one that `searchVector()` built, so Knit knows its text-search language.

`searchVector()` writes the SQL of the generated column itself, so it only accepts plain column names, the weights `A` to `D`, and a text-search configuration name.

The check runs when `defineModelMeta()` is called, so the server, `manage` and your tests all stop at the same place.

## How to fix it

Add the columns with the helpers and name their JavaScript keys in the meta:

```ts [layers/blog/server/database/schema.ts]
import { searchIndex, searchVector, softDeleteColumn } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  body: text('body').notNull().default(''),
  deletedAt: softDeleteColumn(),
  search: searchVector('search', { title: 'A', body: 'B' }),
}, t => [searchIndex(t.search)])

defineModelMeta(post, { softDelete: 'deletedAt', search: 'search' })
```

The keys of `searchVector()`'s second argument are SQL column names (`created_at`, not `createdAt`). Then run `pnpm manage makemigrations`.

## See also

- [Models & data: Soft delete](../models.md#soft-delete)
- [Models & data: Search](../models.md#search)
- [All error codes](index.md)
