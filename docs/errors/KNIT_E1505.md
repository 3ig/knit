# KNIT_E1505: An endpoint ran outside the server

The handler that `defineEndpoint()` returns was called in a process where the server never set up endpoints.

## What you see

```text
[knit:endpoints] An endpoint ran outside the server. Call it over HTTP (createTestClient in tests), or test its logic with runEndpoint().
```

## Why

The exported handler reads the session, the database and the request through the server, which installs that machinery at startup. A Vitest test, a seed, a `pnpm manage` command or a script that imports the route file and calls its default export directly has none of it.

## How to fix it

Call the endpoint over HTTP in an end-to-end test:

```ts [layers/blog/test/word-count.test.ts]
const res = await client.post('/api/blog/word-count', { postId: 1 })
expect(res.status).toBe(200)
```

Or test it without a server with `runEndpoint()`, passing the session and input yourself:

```ts [layers/blog/test/word-count.test.ts]
import { runEndpoint } from '@knit-framework/core/endpoints'
import wordCount from '../server/api/blog/word-count.post'

await expect(runEndpoint(wordCount, { event, session: null, db, body: () => ({ postId: 1 }) }))
  .rejects.toMatchObject({ statusCode: 401 })
```

To reuse the endpoint's logic in a task or a command, move it into a function both call.

## See also

- [Custom endpoints: Testing](../endpoints.md#testing)
- [Testing](../testing.md)
- [All error codes](index.md)
