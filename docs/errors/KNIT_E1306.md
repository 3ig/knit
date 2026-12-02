# KNIT_E1306: Soft delete isn't turned on for this model

`withDeleted()`, `onlyDeleted()`, `restore()` or `hardDelete()` was called on a model without the `softDelete` option.

## What you see

```text
[knit:models] restore(): post has no soft delete. Add `softDelete: '<field>'` to defineModelMeta(blog_post, …) and a softDeleteColumn() field.
```

## Why

These methods only make sense for a model whose deletes move rows to a trash: they read the trash, take a row out of it, or remove a row for good. Without `softDelete`, `delete()` already removes the row and there is no trash to read or restore from, so Knit throws instead of silently doing nothing.

## How to fix it

Turn soft delete on for the model (a nullable timestamp column plus the option), then run `pnpm manage makemigrations`:

```ts [layers/blog/server/database/schema.ts]
import { softDeleteColumn } from '@knit-framework/core/schema'

export const post = pgTable('blog_post', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  deletedAt: softDeleteColumn(),
})

defineModelMeta(post, { softDelete: 'deletedAt' })
```

Or, if the model should keep deleting rows for good, call `delete()` instead of `hardDelete()` and drop the trash calls.

## See also

- [Models & data: Soft delete](../models.md#soft-delete)
- [All error codes](index.md)
