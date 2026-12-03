# Background tasks

Define tasks, enqueue them, run a worker, schedule cron jobs.

Define tasks in any layer's `server/tasks/*.ts`. The server, `manage worker` and `manage runtask` all discover them. Start a new one with the generator:

```bash
pnpm manage generate task blog cleanup     # writes layers/blog/server/tasks/cleanup.ts: task `blog.cleanup`
```

A running `pnpm dev` picks up the new file by itself. `knit_describe` with `section: "tasks"` (or `pnpm -s manage runtask --json`) lists every task and its schedule.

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

## Crashes, leases and timeouts

With the database backend, a worker that claims a task takes a **lease** on it: `knit_task.locked_until`, two minutes ahead. While the task runs, the worker renews the lease every 30 seconds. `locked_by` records which worker holds it, as `host:pid:random`. The random part changes every time a process starts, so a restarted container whose process got the same pid (often 1) is not mistaken for the one that died.

Every worker (the in-server worker and `pnpm manage worker`) looks for interrupted tasks when it starts and every 30 seconds after that. A running task counts as interrupted when:

- its lease has passed, because its worker stopped renewing it (the process crashed, the machine went away, or the event loop was blocked for two minutes);
- its worker ran on this host and that process no longer exists, or it was an earlier process with this process's pid;
- it was claimed before Knit 0.7.1 (no lease) and has been running longer than `NUXT_KNIT_TASKS_STALE_AFTER` (default one hour).

An interrupted run counts as a failed attempt. The task goes back to `pending` and runs again right away, or, if it has used all of its `maxAttempts`, it becomes `failed` with the error `Worker stopped while running (attempt 3 of 3)`. A task that crashes its process every time therefore stops after `maxAttempts` runs instead of taking down one worker after another.

A worker that lost its lease can no longer write the task's outcome. If it finishes after another worker took the task over, it logs `result discarded` and leaves the row alone, so a task is never marked succeeded twice. Your task can still have run twice, so write tasks that are safe to repeat (for example, check whether the email was already sent).

Give a task a `timeout` (seconds) when it might hang:

```ts
export const syncFeed = defineTask({
  name: 'blog.sync-feed',
  timeout: 300,                        // one attempt may take 5 minutes
  async run(payload: { url: string }, ctx) {
    const res = await fetch(payload.url, { signal: ctx.signal })   // stops when the attempt is given up
    // …
  },
})
```

When the timeout passes, the worker records the attempt as failed (`Timed out after 300 s (attempt 1 of 3)`), retries or fails the task as for any other error, and moves on. JavaScript can't stop a running function, so the run keeps going in the background, but its result is ignored. `ctx.signal` is aborted at that moment (and when the worker loses the lease): pass it to `fetch()` or check `ctx.signal.aborted` in long loops to stop early. Without `timeout`, an attempt may run as long as it needs, as long as its worker is alive.

### Rolling deploys

During a deploy, old and new versions of the app run side by side and share the queue. If a worker picks up a task its version doesn't define (the new version added it, or the old one removed it), it puts the task back for a minute without using an attempt, so a worker that knows it can take it. A task that no worker has recognised an hour after it was enqueued fails with `Unknown task "blog.new-task": … Gave up 60 minutes after it was enqueued`. Deploy the code that defines it, then retry it from the admin (Tasks, **Retry selected**).

Scheduled runs are claimed and enqueued in one transaction, so if the enqueue fails, the claim is rolled back and the run isn't silently lost. Only a missing `knit_task_schedule` table (migrations not applied yet) makes every process enqueue scheduled tasks on its own, with a warning; any other database error skips that run and logs it.

## Built-in tasks

Knit registers a few tasks of its own. They show in the admin under Tasks and in `pnpm manage describe tasks` like yours.

| Task | When | What it does |
| --- | --- | --- |
| `knit.send-mail` | enqueued by `queueMail()` | Sends one email, up to five attempts ([Email](email.md#mail-that-must-not-fail-the-request)). |
| `knit.prune-rate-limits` | hourly | Deletes expired rows of `knit_rate_limit` ([Security](security.md#rate-limiting)). |

Scheduled ones run only with `NUXT_KNIT_TASKS_BACKEND=database`, like every cron schedule.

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

## Run a task by hand

`pnpm manage runtask <name>` runs a task once, in its own process, and prints the result:

```bash
pnpm manage runtask                                              # list the tasks
pnpm manage runtask blog.word-count --payload '{"postId":1}'     # run it now
pnpm -s manage runtask blog.word-count --payload '{"postId":1}' --json   # { name, ms, ok, result } or { …, ok: false, error }
```

With `--json`, a failed task exits with code 1. `runtask` opens the database itself, so with the embedded PGlite database stop `pnpm dev` first ([KNIT_E1201](errors/KNIT_E1201.md)).

## Check that a task ran

- **Immediate backend** (the default): `enqueue()` returns when the task has finished; its `status` is `succeeded` or `failed`, with `result` or `error`. Task logs (`ctx.log`) and failures go to the server log under the `tasks` scope.
- **Database backend**: every run is a row in `knit_task`. `getTaskResult(id)` reads it from server code. From a terminal, query the table (stop `pnpm dev` first on PGlite):

  ```bash
  pnpm manage dbshell -c "select id, name, status, attempts, error, finished_at from knit_task order by created_at desc limit 10"
  ```

  `status` is `pending`, `running`, `succeeded` or `failed`. A row in `running` whose `locked_until` is in the past belongs to a worker that died; the next worker sweep (within 30 seconds) requeues or fails it. A row stuck in `pending` means no worker is running: check `NUXT_KNIT_TASKS_SERVER_WORKER`, or start `pnpm manage worker --burst` to process the queue and exit.

## Test a task

Test a task in a unit test, against an in-memory database. Outside the server nothing sets up the task runtime, so call `configureTasks()` first ([KNIT_E1701](errors/KNIT_E1701.md)), and pass the task object, not its name:

```ts
// layers/blog/test/tasks.test.ts
import * as coreSchema from '@knit-framework/core/schema'
import { configureTasks, enqueue, executeTask, type QueueDatabase } from '@knit-framework/core/tasks'
import { createTestDatabase, type TestDatabase } from '@knit-framework/core/testing'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import * as blogSchema from '../server/database/schema'
import { wordCount } from '../server/tasks/blog'

const schema = { ...coreSchema, ...blogSchema }

let t: TestDatabase<typeof schema>
beforeAll(async () => {
  t = await createTestDatabase({ schema })
  configureTasks({ backend: 'immediate', db: () => t.db as unknown as QueueDatabase, maxAttempts: 1, retryDelay: 1, log: () => {} })
})
beforeEach(() => t.reset())
afterAll(() => t.close())

it('counts the words of a post', async () => {
  const [row] = await t.db.insert(blogSchema.post).values({ title: 'Hi', slug: 'hi', body: 'one two three' }).returning()
  const info = await enqueue(wordCount, { postId: row!.id })
  expect(info.status).toBe('succeeded')
  expect(info.result?.words).toBe(3)
})

it('fails for a missing post', async () => {
  const outcome = await executeTask(wordCount, { postId: 999 }, { id: null, attempt: 1 })
  expect(outcome).toMatchObject({ ok: false })
})
```

`executeTask()` runs the task once and never throws: it returns `{ ok: true, result }` or `{ ok: false, error }`. `log: () => {}` keeps task logs out of the test output. The cast is needed because the queue only knows the database driver, not your schema. Run it with `pnpm manage test --unit`.

## See also

- [Testing](testing.md)
- [Deployment](deployment/index.md)
- [`manage` CLI](cli.md)
