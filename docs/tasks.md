# Background tasks

Define tasks, enqueue them, run a worker, schedule cron jobs.

Define tasks in any layer's `server/tasks/*.ts`. The server, `manage worker` and `manage runtask` all discover them.

```ts
// layers/blog/server/tasks/blog.ts
import { eq } from 'drizzle-orm'
import { defineTask } from '@knit-framework/core/tasks'
import { post } from '../database/schema'

export const wordCount = defineTask({
  name: 'blog.word-count',
  async run(payload: { postId: number }, ctx) {
    const [row] = await ctx.db.select().from(post).where(eq(post.id, payload.postId))
    return { words: row?.body.split(/\s+/).length ?? 0 }   // JSON-serialisable
  },
})

export const nightly = defineTask({
  name: 'blog.nightly',
  schedule: '0 3 * * *',          // cron; enqueued by the worker or by Nitro's scheduler
  async run(_payload, ctx) { ctx.log('cleaning up') },
})
```

```ts
// any server route (auto-imported)
const task = await enqueue('blog.word-count', { postId: 1 })            // or enqueue(wordCount, …)
await enqueue('blog.word-count', { postId: 1 }, { runAt: new Date(Date.now() + 60_000) })
await getTaskResult(task.id!)                                            // database backend
```

Task files run inside Nitro and inside the CLI. Use `ctx.db`, which is typed with the merged schema, and explicit imports. Nitro auto-imports aren't available in them. `ctx` also has `enqueue`, `log`, `attempt` and `id`.

| Backend (`NUXT_KNIT_TASKS_BACKEND`) | Behaviour |
| --- | --- |
| `immediate` (default) | `enqueue()` runs the task in-process, once, and returns its result. A future `runAt` uses an in-memory timer. |
| `database` | `enqueue()` inserts a row in `knit_task` (status, attempts, result, error, runAt). Failures retry with exponential backoff (`maxAttempts`, `retryDelay`). |

With the database backend, the running server processes the queue itself (`NUXT_KNIT_TASKS_SERVER_WORKER=always`), because PGlite is single-process. When the server is stopped, run `pnpm manage worker [--concurrency 2] [--burst] [--no-schedule]`. Ctrl+C stops it gracefully: running tasks finish first. Scheduled tasks are enqueued by Nitro's `scheduledTasks` while the server runs, and by the worker otherwise. Each process runs the schedule, and each due run is first claimed in `knit_task_schedule` (task name + due time), so with several server instances, or a server plus `manage worker`, a scheduled task still runs once. `pnpm manage runtask <name> --payload '{"postId":1}'` runs a task right away. Add `--enqueue` to queue it instead, or omit the name to list all tasks.

## Typed tasks

`defineTask` records the task's name, payload and result, so enqueueing by name is checked:

```ts
const info = await enqueue('blog.word-count', { postId: 1 })   // payload checked against the task
info.result?.words                                             // typed; null until it has succeeded
await enqueue('blog.stats')                                    // payload optional when the task takes none
await enqueue('nope.task')                                     // compile error
type Payload = Knit.Tasks['blog.word-count']['payload']
```

Results cross a JSON boundary, so dates arrive as strings. Inside a task, `ctx.enqueue` is not
checked by name; pass the task object there (`ctx.enqueue(otherTask, payload)`).

## See also

- [Deployment](deployment/index.md)
- [`manage` CLI](cli.md)
