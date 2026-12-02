# KNIT_E1406: An admin component is missing

An admin registration names a component that no layer's `app/admin/` folder provides, or an `app/admin/` component has the name of one of the admin's own.

## What you see

From `pnpm manage check`:

```text
Admin "blog_post" listDisplay "comments": component "CommentCell" not found (expected app/admin/CommentCell.vue in a layer, registered as <AdminCommentCell>)
layers/blog/app/admin/Navbar.vue is registered as <AdminNavbar>, which an admin component already uses
```

In `pnpm dev`, the admin shows a placeholder ("No component AdminCommentCell") where the component should be. In production it shows nothing there.

## Why

Custom widgets (`widgets: { field: { component } }`), computed list columns (`component`), edit-page panels (`panels`) and dashboard cards (`registerDashboardCard`) name a Vue component without its prefix. The admin looks it up as `Admin<Name>`, which Nuxt registers for each `.vue` file in a layer's `app/admin/` folder: `app/admin/CommentsCell.vue` → `AdminCommentsCell`. A typo, a file in another folder (such as `app/components/`), or a renamed file leaves the name unresolved.

Knit's own admin components (`app/components/admin/*.vue` in core, e.g. `AdminNavbar`, `AdminCellValue`) use the same prefix, so an `app/admin/Navbar.vue` would clash with one of them.

## How to fix it

Create the component, or fix the name to match the file (without `Admin`):

```ts [layers/blog/admin.ts]
registerAdminModel(post, {
  listDisplay: ['title', { name: 'comments', value: row => row.id, component: 'CommentsCell' }],
})
```

```text
layers/blog/app/admin/CommentsCell.vue
```

For a clash, rename your file (`app/admin/BlogNavbar.vue`) and the name in `admin.ts`. A new `app/admin/` folder needs a `pnpm dev` restart. Then run:

```bash
pnpm manage check
```

## See also

- [Admin: Extending the admin](../admin.md#extending-the-admin)
- [All error codes](index.md)
