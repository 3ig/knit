# KNIT_E1503: A resource slug is already used

Two resources for different tables have the same slug.

## What you see

When the server starts:

```text
[knit:resources] Slug "posts" is already used by table "blog_post".
```

## Why

Every resource is served at `<prefix>/<slug>`, so a slug can belong to one table only. The slug defaults to the SQL table name, which is unique. You get this error when you set `slug` yourself and two resources, in the same layer or in different ones, use the same value for different tables.

Exporting the same resource twice, or two resources with the same slug for the same table, is not an error: the later one replaces the earlier one.

## How to fix it

Give one of the resources another slug, or remove `slug` to use the table name:

```ts [layers/news/server/resources/posts.ts]
import { defineResource } from '@knit-framework/core/resources'
import { newsPost } from '../database/schema'

export default defineResource(newsPost, {
  slug: 'news-posts',
  permissions: { list: 'public', retrieve: 'public' },
})
```

To find both definitions, search the layers' resource files:

```bash
grep -rn "slug: 'posts'" layers/*/server/resources
```

`pnpm manage routes --kind resources` lists every resource and its URL. Update `useResource()` calls and any client that used the renamed slug.

## See also

- [Resources: Where resources live](../resources.md#where-resources-live)
- [All error codes](index.md)
