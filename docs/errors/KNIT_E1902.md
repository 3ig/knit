# KNIT_E1902: A custom permission codename is not valid

A model's `customPermissions` contains a codename that isn't snake_case.

## What you see

```text
[knit:permissions] Invalid custom permission codename "publishPost" on blog_post; use snake_case.
```

## Why

At startup Knit creates the `view`, `add`, `change` and `delete` permissions of every registered admin model, plus each entry of its `customPermissions`. A codename becomes part of the permission string (`blog.publish_post`) and is stored in `auth_permission`, so it must start with a lowercase letter and contain only lowercase letters, digits and `_`. `publishPost`, `publish-post`, `Publish` and `blog.publish_post` (with the app label) are all rejected.

## How to fix it

Write the codename in snake_case, without the app label, in the layer's `admin.ts`:

```ts [layers/blog/admin.ts]
registerAdminModel(post, {
  customPermissions: [
    'publish_post',
    { codename: 'feature_post', name: 'Can feature posts on the home page' },
  ],
})
```

Then use it with the app label in front:

```ts [layers/blog/server/api/posts/[id]/publish.post.ts]
await requirePermission(event, 'blog.publish_post')
```

The permission is created the next time the server starts.

## See also

- [Groups & permissions](../auth.md#groups-permissions)
- [Admin](../admin.md)
- [All error codes](index.md)
