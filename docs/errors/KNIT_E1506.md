# KNIT_E1506: An endpoint returned a result its response schema rejects

The handler of a `defineEndpoint()` route returned something that doesn't match the endpoint's `response` schema.

## What you see

The caller gets a 500, and the server logs:

```text
[knit:endpoints] The handler's result does not match its `response` schema: publishedAt: Invalid input: expected date, received null
```

Each part after the colon is a path in the result and what is wrong with it (`(root)` for the result itself).

## Why

Knit parses every result with the `response` schema before sending it, so the response always has the shape the OpenAPI document promises and keys the schema doesn't list never leave the server. A result that fails that parse is a bug in the handler or the schema, not in the request, so the caller gets a 500 instead of a wrong answer. TypeScript usually catches it first; it slips through with values typed `any` or `unknown`, a cast, or a database column that can be `null` when the schema says it can't.

## How to fix it

Make the two agree. A common case is a column that can be `null`:

```ts [layers/blog/server/api/blog/posts/[id]/summary.get.ts]
import { defineEndpoint, z } from '@knit-framework/core/endpoints'

export default defineEndpoint({
  permission: 'public',
  params: z.object({ id: z.coerce.number().int().positive() }),
  // publishedAt is null for a draft: without .nullable(), every draft is a 500
  response: z.object({ title: z.string(), publishedAt: z.date().nullable() }),
  handler: async ({ params, actor }) => {
    const post = await useModel(tables.post).as(actor).get(params.id)
    return { title: post.title, publishedAt: post.publishedAt }
  },
})
```

Use `.nullable()` for a value that can be `null`, `.optional()` for a key that can be missing, and the type the handler really returns (a `string` from a raw SQL count, a `Date` from a timestamp column). Or change the handler to return what the schema describes.

## See also

- [Custom endpoints: Options](../endpoints.md#options)
- [All error codes](index.md)
