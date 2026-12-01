# KNIT_E1401: An admin option names a column the table doesn't have

An option in `registerAdminModel()` names a field that isn't a column of the table it applies to.

## What you see

From `pnpm manage check`:

```text
Admin "shop_product": listDisplay: unknown field "in_stock" (did you mean "inStock"?)
```

When the admin opens a model with an inline or many-to-many:

```text
[knit:admin] inline on "blog_category": "blog_post" has no column "category".
[knit:admin] manyToMany on "blog_post": "blog_post_tag" has no column "tag_id".
```

## Why

Admin options refer to columns by their JavaScript property names from `schema.ts` (`inStock`), not their SQL names (`in_stock`). TypeScript catches most mistakes in a typed `admin.ts`, but untyped edits, generated code and renamed columns slip through.

For list and form options (`listDisplay`, `searchFields`, `ordering`, `fields`, `fieldsets`, `help`, `prepopulatedFields` and the like), `registerAdminModel()` logs a warning and ignores the unknown field, and `pnpm manage check` reports it as an error. For `fkField` in `tabularInline()`, and `sourceField` and `targetField` in `manyToMany()`, the admin can't work without the column, so it throws when it builds that model.

## How to fix it

Use the property name, as the "did you mean" suggests:

```ts [layers/shop/admin.ts]
registerAdminModel(product, {
  listDisplay: ['name', 'price', 'inStock'],
  ordering: ['-createdAt'],
})
```

For inlines and many-to-many, name the column on the child or join table:

```ts [layers/blog/admin.ts]
registerAdminModel(category, {
  inlines: [tabularInline(post, { fkField: 'categoryId' })],
})
registerAdminModel(post, {
  manyToMany: [manyToMany(postTag, { sourceField: 'postId', targetField: 'tagId', target: tag })],
})
```

Then run:

```bash
pnpm manage check
```

## See also

- [Admin](../admin.md)
- [All error codes](index.md)
