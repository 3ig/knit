# KNIT_E1601: A channel pattern is not valid

A `defineChannel()` call was given a pattern Knit can't compile.

## What you see

```text
[knit:realtime] Invalid channel pattern "post:{id}:{id}": parameter "id" appears twice.
```

Other reasons in the same message: `use 1–200 characters.` and `segment "post id" must be a literal, "*" or "{name}".`

## Why

Channel patterns are compiled when the module that declares them loads, so the error appears at startup (or when `pnpm dev` picks up the file). A pattern is split into segments at `:`. Each segment must be one of:

- a literal of letters, digits and `_ - . @`,
- `*`, matching any one segment,
- `{name}`, matching any one segment and exposing it as `ctx.params.name`. The name starts with a letter or `_`.

Empty segments (`post::1`, a trailing `:`), spaces, slashes and other punctuation are rejected, and a parameter name may appear only once.

## How to fix it

Fix the pattern in the layer's `server/channels/*.ts` file:

```ts [layers/blog/server/channels/comments.ts]
import { defineChannel } from '@knit-framework/core/realtime'

// Was 'comments/post/{id}': segments are separated by ":"
export const postComments = defineChannel('comments:post:{id}', { authorize: 'public' })
```

Use a different name for each parameter (`'thread:{threadId}:reply:{replyId}'`), and keep the whole pattern under 200 characters.

## See also

- [Realtime: channels](../realtime.md#channels)
- [All error codes](index.md)
