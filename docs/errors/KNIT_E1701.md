# KNIT_E1701: Tasks are not set up in this process

Code enqueued or ran a task in a process where Knit's task runtime was never configured.

## What you see

```text
[knit:tasks] Tasks are not set up in this process. Enqueue and run tasks from server code (requests, plugins), `pnpm manage runtask` or `pnpm manage worker`; a standalone script must call configureTasks() first.
```

## Why

`enqueue()` and task execution need a runtime that says which backend to use and which database to write to. The server sets it up at startup, and `pnpm manage runtask` and `pnpm manage worker` set it up before they run. Nothing else does. So the error appears when you call `enqueue()` from a custom `pnpm manage` command, a seed, `pnpm manage shell`, a Vitest test or a plain Node script. It also appears when a task object's Nitro `run()` is called outside the server.

## How to fix it

From the command line, run the task with the command made for it:

```bash
pnpm manage runtask blog.word-count --payload '{"postId":1}'
pnpm manage runtask blog.word-count --payload '{"postId":1}' --enqueue
```

In a test or a standalone script, configure the runtime first:

```ts [layers/blog/test/tasks.test.ts]
import { configureTasks, enqueue, type QueueDatabase } from '@knit-framework/core/tasks'
import { wordCount } from '../server/tasks/blog'

configureTasks({ backend: 'immediate', db: () => t.db as unknown as QueueDatabase, maxAttempts: 1, retryDelay: 1 })
const info = await enqueue(wordCount, { postId: 1 })
```

Pass the task object rather than its name in this case, because nothing has registered the project's tasks by name.

## See also

- [Background tasks](../tasks.md)
- [`manage` CLI: tasks](../cli.md#tasks-cache-tests)
- [All error codes](index.md)
