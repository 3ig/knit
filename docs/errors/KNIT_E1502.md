# KNIT_E1502: A resource slug is not valid

`defineResource()` got a slug that can't be used as a URL segment, or that collides with a path the resource endpoints use themselves.

## What you see

```text
[knit:resources] Invalid resource slug "blog posts" (letters, digits, "-" and "_"; not openapi.json, docs, _schema, _choices).
```

## Why

The slug is the resource's URL segment: `GET /api/r/<slug>`, `PATCH /api/r/<slug>/:id`. It must start with a letter or digit and contain only letters, digits, `-` and `_`. It also can't be `openapi.json`, `docs`, `_schema` or `_choices`: those paths already mean something under the prefix.

Without a `slug` option the SQL table name is used (`blog_post`), which is always valid. So this error comes from a hand-written `slug`, for example with a space, a slash, a dot or a leading `_`.

## How to fix it

Use a slug made of letters, digits, `-` and `_`:

```ts [layers/blog/server/resources/posts.ts]
import { defineResource } from '@knit-framework/core/resources'
import { post } from '../database/schema'

export default defineResource(post, {
  slug: 'posts',
  permissions: { list: 'public', retrieve: 'public' },
})
```

The slug also types `useResource('posts')` on the client, so update those calls to the new name. A running `pnpm dev` picks up the change.

## See also

- [Resources: Options](../resources.md#options)
- [All error codes](index.md)
