# KNIT_E1602: A channel or event name is not valid

`publish()` was called with a channel name or an event name that can't be sent.

## What you see

```text
Invalid channel name "comments:post:".
```

or

```text
Event names must be 1–100 characters.
```

## Why

A published message goes to one concrete channel, so the name must be a real name, not a pattern. A channel name is 1 to 200 characters of letters, digits and `_ - . : @`, with no empty segment between colons. `*` and `{id}` are only allowed in `defineChannel()` declarations. The event name must be a non-empty string of at most 100 characters.

The most common cause is a template string built from a missing value: `` `comments:post:${post.id}` `` with `post.id` undefined gives `comments:post:undefined`, which is valid but wrong, while an empty string gives `comments:post:`, which is rejected.

## How to fix it

Build the name from a value you have checked, and pass a short event name:

```ts [layers/blog/server/api/posts/[id]/comments.post.ts]
import { publish } from '@knit-framework/core/realtime'

if (!row.postId) throw createError({ statusCode: 400 })
await publish(`comments:post:${row.postId}`, 'created', { id: row.id })
```

Literal names are checked at compile time against your declared channels, so prefer them where you can. Run `pnpm manage describe --section channels` to list the patterns your project declares.

## See also

- [Realtime: publishing](../realtime.md#publishing)
- [Typed channels](../realtime.md#typed-channels)
- [All error codes](index.md)
