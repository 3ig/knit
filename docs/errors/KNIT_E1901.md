# KNIT_E1901: Not a permission

A permission check or grant got a string that isn't in the `<app>.<codename>` form.

## What you see

```text
[knit:permissions] "publish_post" is not a permission; use "<app>.<codename>", e.g. "blog.change_post".
```

## Why

Every permission is addressed by its app label and its codename, joined by a dot: `blog.change_post`. Knit splits the string at the first dot, and refuses it when there is no dot, when the dot is the first character, or when it is the last. So `publish_post`, `.publish_post` and `blog.` all fail. The helpers that check users or resolve permission ids (`hasPerm` and `hasPerms` with a user row, `userHasPerm`, `userHasPerms`, `permissionIds` and the `set…Permissions` helpers) validate every string first.

The app label is the layer's label (`knit: { app: 'blog' }` in its `nuxt.config.ts`, or the layer name in snake_case), not the table name.

## How to fix it

Add the app label in front of the codename:

```ts [layers/blog/server/tasks/notify.ts]
import { userHasPerm } from '@knit-framework/core/permissions'

// Was 'publish_post'
if (await userHasPerm(ctx.db, author, 'blog.publish_post')) {
  // …
}
```

`hasPerm`, `hasPerms` and `requirePermission` autocomplete permission names from your project's models, so prefer them in server code. To see the labels and permissions of your project:

```bash
pnpm manage describe --section apps
pnpm manage describe --section resources
```

## See also

- [Groups & permissions](../auth.md#groups-permissions)
- [Typed permission names](../auth.md#typed-permission-names)
- [All error codes](index.md)
