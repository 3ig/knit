# KNIT_E1903: Unknown permission

Code tried to grant a permission that doesn't exist in the `auth_permission` table.

## What you see

```text
[knit:permissions] Unknown permission "blog.publish_post".
```

## Why

`permissionIds()` turns permission strings into row ids, and `setGroupPermissions`, `setUserPermissions` and your own seeds or commands use it to grant permissions. Each string must match a row in `auth_permission`. Those rows are created by the **running server**: at startup it creates `view`, `add`, `change` and `delete` for every registered admin model, plus each model's `customPermissions`.

So a permission is unknown when:

- the string is misspelled, or uses the table name instead of the app label (`blog_post.change_post` instead of `blog.change_post`);
- the model isn't registered in the admin, or the custom permission isn't in its `customPermissions`;
- the server hasn't started since you added it, for example in a fresh database where only `pnpm manage migrate` and `pnpm manage seed` have run.

## How to fix it

Check the spelling against the models and labels of your project:

```bash
pnpm manage describe --section admin
```

Make sure the model is registered and declares any custom permission:

```ts [layers/blog/admin.ts]
registerAdminModel(post, { customPermissions: ['publish_post'] })
```

Then start the server once so it creates the rows, and run your seed or command again:

```bash
pnpm dev
pnpm manage seed
```

## See also

- [Groups & permissions](../auth.md#groups-permissions)
- [Seeds](../cli.md#seeds)
- [All error codes](index.md)
