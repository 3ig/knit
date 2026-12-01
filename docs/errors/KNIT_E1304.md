# KNIT_E1304: A query uses a relation that isn't defined

A relational query asked for `with: { … }` on a relation that the schema doesn't define.

## What you see

```text
GET /api/posts 500: Cannot read properties of undefined (reading 'referencedTable')
Hint: A relational query uses `with: { … }` for a relation that is not defined. Add `export const xRelations = relations(table, ({ one, many }) => ({ … }))` next to the table in its schema.ts (see docs/models.md).
See KNIT_E1304 · https://3ig.github.io/knit/docs/errors/KNIT_E1304
```

## Why

Drizzle's relational queries (`useDB().query.post.findMany({ with: { author: true } })`) don't follow foreign keys on their own. They follow relations declared with `relations()` from `drizzle-orm`. When `with` names a relation that isn't declared, or isn't part of the merged schema, Drizzle fails with this unhelpful `TypeError`. Knit recognizes it and adds the hint.

The usual causes: no `relations()` for the table yet, a relation with a different name than the one in `with`, a `relations()` that isn't exported from `schema.ts` (Knit only merges exports), or a `many()` with no matching `one()` on the other table.

## How to fix it

Declare and export the relation next to the table:

```ts [layers/blog/server/database/schema.ts]
import { relations } from 'drizzle-orm'
import { user } from '@knit-framework/core/schema'

export const postRelations = relations(post, ({ one }) => ({
  author: one(user, { fields: [post.authorId], references: [user.id] }),
}))
```

For a one-to-many, declare both sides: `many(comment)` on the post and `one(post, { fields: [comment.postId], references: [post.id] })` on the comment.

Relations don't change the database, so no migration is needed. A running `pnpm dev` picks up the change.

## See also

- [Getting started: your first app](../getting-started.md#your-first-app)
- [Troubleshooting](../troubleshooting.md)
- [All error codes](index.md)
