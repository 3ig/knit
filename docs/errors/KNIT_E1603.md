# KNIT_E1603: A realtime message is too large

A message passed to `publish()` is bigger than the realtime size limit.

## What you see

```text
Message on "comments:post:42" is 81234 bytes, over the 65536-byte limit (NUXT_KNIT_REALTIME_MAX_PAYLOAD). Publish ids and let clients fetch the rest.
```

## Why

Knit serializes the whole message (channel, event, id and your `data`) to JSON and measures it in bytes before sending. When it is larger than `NUXT_KNIT_REALTIME_MAX_PAYLOAD` (64 KiB by default), the publish fails and nothing is sent. Large messages usually mean a whole row, a long text field or a list of rows is being broadcast. With `broadcastModel()`, the default `serialize` sends the whole row.

## How to fix it

Send ids and a few display fields, and let the client fetch the rest through its normal API. That also keeps permission checks in one place:

```ts [layers/blog/server/database/schema.ts]
broadcastModel(comment, {
  channel: row => `comments:post:${row.postId}`,
  serialize: row => ({ id: row.id, authorId: row.authorId, approved: row.approved }),
})
```

If you really need bigger messages, raise the limit (in bytes):

```bash
NUXT_KNIT_REALTIME_MAX_PAYLOAD=131072
```

Every process that publishes reads the setting, including `pnpm manage worker`.

## See also

- [Realtime: publishing](../realtime.md#publishing)
- [Limits and caveats](../realtime.md#limits-and-caveats)
- [All error codes](index.md)
