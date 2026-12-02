# KNIT_E1504: An endpoint has no permission

`defineEndpoint()` was called without a `permission` option.

## What you see

When the server loads the route file:

```text
[knit:endpoints] defineEndpoint() needs a `permission` ('public', 'authenticated', 'staff', 'superuser', a permission such as 'blog.change_post', or a function).
```

## Why

An endpoint has no default rule. A route that forgot its check would otherwise be open to everyone, so Knit asks every endpoint to say who may call it, even when the answer is "anyone". TypeScript reports the missing option too; the error shows up when the file is plain JavaScript, or when the value is `undefined` at runtime (a variable that was never set).

## How to fix it

Add `permission`:

```ts [layers/blog/server/api/blog/word-count.post.ts]
import { defineEndpoint, z } from '@knit-framework/core/endpoints'

export default defineEndpoint({
  permission: 'authenticated',
  body: z.object({ postId: z.coerce.number().int().positive() }),
  handler: ({ body }) => ({ postId: body.postId }),
})
```

Use `'public'` for a route anyone may call, a role (`'staff'`, `'superuser'`), a permission (`'blog.change_post'`), a function `(ctx) => boolean`, or an array of those (any of them allows).

## See also

- [Custom endpoints: Permission](../endpoints.md#permission)
- [All error codes](index.md)
