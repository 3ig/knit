# KNIT_E1402: A many-to-many target is not registered in the admin

A `manyToMany()` on an admin model points at a target table that has no `registerAdminModel()` of its own.

## What you see

When you open the model in the admin:

```text
[knit:admin] manyToMany on "blog_post": "blog_tag" must be registered with registerAdminModel().
```

## Why

`manyToMany(joinTable, { sourceField, targetField, target })` adds a searchable multi-select to the change form. The options come from the target model's admin entry: its slug, its label and its `displayField`, and they are loaded through its admin API. A table that isn't registered has none of these, so the admin can't build the field.

This usually happens when the target's registration was forgotten, lives in a layer the app doesn't extend, or registers a different table object than the one passed as `target`.

## How to fix it

Register the target table too, in any layer's `admin.ts`:

```ts [layers/blog/admin.ts]
import { manyToMany, registerAdminModel } from '@knit-framework/core/admin'
import { post, postTag, tag } from './server/database/schema'

registerAdminModel(tag, { displayField: 'name', searchFields: ['name'] })

registerAdminModel(post, {
  manyToMany: [manyToMany(postTag, { sourceField: 'postId', targetField: 'tagId', target: tag })],
})
```

Set `displayField` on the target so the options read well. If you don't want the target in the sidebar for editing, you can turn off its writes with `permissions: { create: false, update: false, delete: false }`.

Check the registrations:

```bash
pnpm manage check
```

## See also

- [Admin](../admin.md)
- [All error codes](index.md)
