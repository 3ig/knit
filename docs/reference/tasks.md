# Tasks

Background tasks: `defineTask`, `enqueue`, the queue and the worker. For concepts and examples, read the [guide](../tasks.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/tasks`

### configureTasks

Sets up the task runtime for this process: the backend, the database and the retry defaults.
The server and `pnpm manage worker` / `runtask` call it for you; call it yourself in a test or
a standalone script before `enqueue()`. A later call replaces the earlier one.

```ts
function configureTasks(options: TaskRuntimeOptions): void;
```

`import { configureTasks } from '@knit-framework/core/tasks'`

**Example**

```ts
configureTasks({ backend: 'immediate', db: () => t.db, maxAttempts: 1, retryDelay: 1 })
const info = await enqueue(wordCount, { postId: 1 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/runner.ts#L40)

### createScheduler

Cron scheduler over the registered tasks. Runs missed while the process was down are skipped.
Each due run is claimed first, so it is enqueued once in total: by default in the database, in
the same transaction as the enqueue; with a custom `claim`, by that function, before enqueueing.

```ts
function createScheduler(start: Date = new Date(), claim?: ScheduleClaim): Scheduler;
```

`import { createScheduler } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L89)

### DEFAULT_LEASE_SECONDS

How long a claimed task's lease lasts by default, in seconds (the worker renews it while the task runs).

```ts
const DEFAULT_LEASE_SECONDS: 120
```

`import { DEFAULT_LEASE_SECONDS } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/queue.ts#L33)

### defineTask

Defines a task. Export it from a layer's `server/tasks/*.ts` and it is
discovered by the server and by `manage worker` / `manage runtask`.

The literal `name` and the payload / return types of `run` end up in `Knit.Tasks`, which types
`enqueue('blog.word-count', { postId: 1 })`.

```ts
function defineTask<P, R>(definition: TaskDefinition<P, R>): KnitTask<P, R>
```

`import { defineTask } from '@knit-framework/core/tasks'`

**Example**

```ts
// layers/blog/server/tasks/blog.ts
export const wordCount = defineTask({
  name: 'blog.word-count',
  maxAttempts: 5,
  async run(payload: { postId: number }, ctx) {
    const [row] = await ctx.db.select().from(post).where(eq(post.id, payload.postId))
    return { words: row?.body.split(/\s+/).length ?? 0 }
  },
})
```

**Example**

```ts
// A scheduled task: enqueued every night at 03:00
export const purgeDrafts = defineTask({
  name: 'blog.purge-drafts',
  schedule: '0 3 * * *',
  async run(_payload, ctx) { ctx.log('purging old drafts') },
})
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/registry.ts#L42)

### enqueue

Enqueues a task.
- `immediate` backend: runs it now, in this process, once, and returns the outcome. A future
  `runAt` schedules an in-memory timer instead (not durable; use the database backend for that).
- `database` backend: inserts a `knit_task` row for a worker and returns it as `pending`.

By name, the payload and the result are typed from the task's `defineTask()` and a string
literal must be a registered name (inside a project; elsewhere, e.g. the CLI, names are plain
strings). A task object, or a name computed at runtime (a non-literal `string`), works as well.

```ts
function enqueue(task: KnitTaskName | KnitTask, payload?, options?: EnqueueOptions): Promise<TaskResultInfo>
```

`import { enqueue } from '@knit-framework/core/tasks'`

**Example**

```ts
const info = await enqueue('blog.word-count', { postId: post.id })
info.result?.words // typed from the task; null until it has succeeded

// Run in an hour, with more retries than the task's default
await enqueue(wordCount, { postId: post.id }, { runAt: new Date(Date.now() + 3_600_000), maxAttempts: 5 })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/runner.ts#L156)

### EnqueueArgs

`enqueue('name', …)`'s remaining arguments. The payload may be left out when the task accepts
`{}` (what a missing payload becomes) or `undefined`.

```ts
type EnqueueArgs<P> = unknown extends P ? [
    payload?: unknown,
    options?: EnqueueOptions
] : Record<never, never> extends P ? [
    payload?: P,
    options?: EnqueueOptions
] : undefined extends P ? [
    payload?: P,
    options?: EnqueueOptions
] : [
    payload: P,
    options?: EnqueueOptions
];
```

`import { EnqueueArgs } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L123)

### EnqueueOptions

Options for `enqueue()` and `ctx.enqueue()`.

```ts
interface EnqueueOptions {
    runAt?: Date;
    maxAttempts?: number;
}
```

`import { EnqueueOptions } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `runAt?` | `Date` |  | Earliest time the task may run. |
| `maxAttempts?` | `number` |  | Override the task's `maxAttempts`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L28)

### executeTask

Runs a task once, in this process. Never throws: failures come back as `{ ok: false }`.

```ts
async function executeTask(task: AnyTask, payload: unknown, meta: {
    id: string | null;
    attempt: number;
    traceContext?: Record<string, string> | null | undefined;
    signal?: AbortSignal | undefined;
}): Promise<TaskOutcome>;
```

`import { executeTask } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/runner.ts#L83)

### getTask

The registered task with this name, or `undefined`.

```ts
function getTask(name: string): AnyTask | undefined;
```

`import { getTask } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/registry.ts#L90)

### isKnitTask

True when `value` is a task made by `defineTask()`.

```ts
function isKnitTask(value: unknown): value is AnyTask;
```

`import { isKnitTask } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/registry.ts#L58)

### KnitDynamicString

Accepts a non-literal `string` only: lets a name computed at runtime through, while a string
literal has to be one of the known names (see the overloads of `enqueue`, `useResource`).

```ts
type KnitDynamicString<S extends string> = string extends S ? S : never;
```

`import { KnitDynamicString } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L184)

### KnitJson

A value after `JSON.parse(JSON.stringify(value))`: what crosses the task queue.
Dates become strings and `undefined` becomes `null`, recursively.

```ts
type KnitJson<V> = V // with Date → string and undefined → null, recursively
```

`import { KnitJson } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L128)

### knitTask

The `knit_task` table behind the `database` backend: one row per enqueued task, with its
payload, status, attempts, result and error.

```ts
const knitTask: PgTableWithColumns<{ name: "knit_task"; schema: undefined; columns: { id: PgColumn<{ name: "id"; tableName: "knit_task"; dataType: "string"; columnType: "PgText"; data: string; driverParam: string; notNull: true; hasDefault: false; isPrimaryKey: true; isAutoincrement: false; hasRuntimeDefault: false; enumValues: [string, ...string[]]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; name: PgColumn<{ name: "name"; tableName: "knit_task"; dataType: "string"; columnType: "PgText"; data: string; driverParam: string; notNull: true; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: [string, ...string[]]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; payload: PgColumn<{ name: "payload"; tableName: "knit_task"; dataType: "json"; columnType: "PgJsonb"; data: unknown; driverParam: unknown; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; status: PgColumn<{ name: "status"; tableName: "knit_task"; dataType: "string"; columnType: "PgText"; data: "pending" | "running" | "succeeded" | "failed"; driverParam: string; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: ["pending", "running", "succeeded", "failed"]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; attempts: PgColumn<{ name: "attempts"; tableName: "knit_task"; dataType: "number"; columnType: "PgInteger"; data: number; driverParam: string | number; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; maxAttempts: PgColumn<{ name: "max_attempts"; tableName: "knit_task"; dataType: "number"; columnType: "PgInteger"; data: number; driverParam: string | number; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; result: PgColumn<{ name: "result"; tableName: "knit_task"; dataType: "json"; columnType: "PgJsonb"; data: unknown; driverParam: unknown; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; error: PgColumn<{ name: "error"; tableName: "knit_task"; dataType: "string"; columnType: "PgText"; data: string; driverParam: string; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: [string, ...string[]]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; runAt: PgColumn<{ name: "run_at"; tableName: "knit_task"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; startedAt: PgColumn<{ name: "started_at"; tableName: "knit_task"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; finishedAt: PgColumn<{ name: "finished_at"; tableName: "knit_task"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; lockedBy: PgColumn<{ name: "locked_by"; tableName: "knit_task"; dataType: "string"; columnType: "PgText"; data: string; driverParam: string; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: [string, ...string[]]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; lockedUntil: PgColumn<{ name: "locked_until"; tableName: "knit_task"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; traceContext: PgColumn<{ name: "trace_context"; tableName: "knit_task"; dataType: "json"; columnType: "PgJsonb"; data: Record<string, string>; driverParam: unknown; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, { $type: Record<string, string>; }>; createdAt: PgColumn<{ name: "created_at"; tableName: "knit_task"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; updatedAt: PgColumn<{ name: "updated_at"; tableName: "knit_task"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; }; dialect: "pg"; }>
```

`import { knitTask } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L13)

### KnitTask

A defined task. Also a valid Nitro task (`meta` + `run(event)`), so Nitro DevTools can run it.

```ts
interface KnitTask<P = unknown, R = unknown, N extends string = string> {
    readonly kind: 'knit-task';
    readonly definition: TaskDefinition<P, R, N>;
    readonly meta: {
        name: string;
        description?: string | undefined;
    };
    run(event: {
        payload?: Record<string, unknown>;
    }): Promise<{
        result: TaskResultInfo;
    }>;
}
```

`import { KnitTask } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `kind` | `'knit-task'` |  | Always `'knit-task'`; how Knit recognises task exports. |
| `definition` | `TaskDefinition<P, R, N>` |  | The object passed to `defineTask()`. |
| `meta` | `{ name: string, description?: string | undefined }` |  | Name and description, in the shape Nitro expects. |
| `run` | `(event: { payload?: Record<string, unknown>; }) => Promise<{ result: TaskResultInfo; }>` |  | Nitro's entry point: enqueues the task with `event.payload` and resolves with the outcome. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L86)

### KnitTaskName

A registered task name; `string` when the project has no tasks (or outside a project).

```ts
type KnitTaskName = OrString<keyof KnitTasks & string>;
```

`import { KnitTaskName } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L162)

### KnitTaskPayload

Payload of a task by name (`unknown` for names that are not known at compile time).

```ts
type KnitTaskPayload<Name extends string> = KnitTasks[Name]['payload'] // or unknown
```

`import { KnitTaskPayload } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L168)

### KnitTaskResult

Return value of a task by name (`unknown` for names that are not known at compile time).

```ts
type KnitTaskResult<Name extends string> = KnitTasks[Name]['result'] // or unknown
```

`import { KnitTaskResult } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L176)

### KnitTaskRow

A row of `knit_task`.

```ts
type KnitTaskRow = typeof knitTask.$inferSelect;
```

`import { KnitTaskRow } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L47)

### KnitTasks

The project's tasks by name: `KnitTasks['blog.stats']['payload' | 'result']`.

```ts
type KnitTasks = { [taskName: string]: { payload: unknown, result: unknown } }
```

`import { KnitTasks } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/shared/knit-types.ts#L159)

### knitTaskSchedule

`knit_task_schedule`: one row per scheduled run (task name + the cron time it was due). Every
process runs the scheduler; inserting this row is how exactly one of them claims each run.

```ts
const knitTaskSchedule: PgTableWithColumns<{ name: "knit_task_schedule"; schema: undefined; columns: { name: PgColumn<{ name: "name"; tableName: "knit_task_schedule"; dataType: "string"; columnType: "PgText"; data: string; driverParam: string; notNull: true; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: [string, ...string[]]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; runAt: PgColumn<{ name: "run_at"; tableName: "knit_task_schedule"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: true; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; claimedBy: PgColumn<{ name: "claimed_by"; tableName: "knit_task_schedule"; dataType: "string"; columnType: "PgText"; data: string; driverParam: string; notNull: false; hasDefault: false; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: [string, ...string[]]; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; createdAt: PgColumn<{ name: "created_at"; tableName: "knit_task_schedule"; dataType: "date"; columnType: "PgTimestamp"; data: Date; driverParam: string; notNull: true; hasDefault: true; isPrimaryKey: false; isAutoincrement: false; hasRuntimeDefault: false; enumValues: undefined; baseColumn: never; identity: undefined; generated: undefined; }, {}, {}>; }; dialect: "pg"; }>
```

`import { knitTaskSchedule } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L53)

### listTasks

Every registered task, sorted by name.

```ts
function listTasks(): AnyTask[];
```

`import { listTasks } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/registry.ts#L95)

### processAlive

Whether a process on this host still runs (`EPERM`: it runs, as another user).

```ts
function processAlive(pid: number): boolean;
```

`import { processAlive } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L222)

### processWorkerId

This process's worker id, `host:pid:random`: recorded in `locked_by` on claimed tasks and in
`claimed_by` on scheduled runs. The random part tells a restarted process that got the same pid
(pid 1 in a container) from the one that died.

```ts
const processWorkerId: string
```

`import { processWorkerId } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L31)

### QueueDatabase

What queue operations need: any PGlite Drizzle instance (the schema is irrelevant to them).

```ts
type QueueDatabase = PgliteDatabase<Record<string, unknown>>;
```

`import { QueueDatabase } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L25)

### queueStats

Counts per status, e.g. for `manage worker` start-up output.

```ts
async function queueStats(db: QueueDatabase): Promise<Record<TaskStatus, number>>;
```

`import { queueStats } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/queue.ts#L255)

### requeueInterruptedTasks

Releases tasks interrupted by a dead worker, and only those:
- tasks whose lease (`locked_until`) has expired: their worker, on any host, stopped renewing it;
- tasks claimed by a process on this host that no longer runs (`alive` says so), or by an earlier
  process with this process's pid (after a container restart the new process often gets the same
  pid, e.g. 1);
- rows without a lease (claimed before Knit 0.7.1) running since before `staleBefore`.

Each release counts as a failed attempt: the task goes back to `pending`, or becomes `failed`
("Worker stopped while running (attempt N of M)") once it has used all its attempts. Safe to call
from every instance at any time: a task a live worker holds stays where it is. Every worker
(`runWorker`) calls it periodically; `pnpm manage worker` and the server also call it on start.
Resolves with the number of tasks released (requeued or failed).

```ts
async function requeueInterruptedTasks(db: QueueDatabase, options: {
    host: string;
    alive: (pid: number) => boolean;
    staleBefore: Date;
}): Promise<number>;
```

`import { requeueInterruptedTasks } from '@knit-framework/core/tasks'`

| Parameter | Type | Description |
| --- | --- | --- |
| `db` | `QueueDatabase` |  |
| `options` | `{ host: string; alive: (pid: number) => boolean; staleBefore: Date; }` | `host`: this machine's hostname; `alive(pid)`: whether a local process still runs; `staleBefore`: rows without a lease started before this are released wherever they run. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/queue.ts#L208)

### requeueRunningTasks

Puts every running task (or those started before `startedBefore`) back in the queue, whoever runs
them, without counting the attempt. Use only when no other worker can be running; workers use
`requeueInterruptedTasks`.

```ts
async function requeueRunningTasks(db: QueueDatabase, startedBefore?: Date): Promise<number>;
```

`import { requeueRunningTasks } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/queue.ts#L236)

### runWorker

Processes the `knit_task` queue until `signal` aborts (or, in burst mode, until it is empty).
`pnpm manage worker` is built on it; the tasks runtime (`configureTasks()`) and the task registry
must be set up first. Resolves with what it processed.

```ts
async function runWorker(options: WorkerOptions): Promise<WorkerStats>;
```

`import { runWorker } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L250)

### ScheduleClaim

Decides whether this process enqueues one scheduled run (see `claimScheduledRun`).

```ts
type ScheduleClaim = (name: string, runAt: Date) => Promise<boolean>;
```

`import { ScheduleClaim } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L24)

### Scheduler

A cron scheduler made by `createScheduler()`. Call `tick()` about once a minute.

```ts
interface Scheduler {
    tick: (now?: Date) => Promise<string[]>;
}
```

`import { Scheduler } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `tick` | `(now?: Date) => Promise<string[]>` |  | Enqueues every scheduled task with a run due in (lastTick, now]; returns their names. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L18)

### TASK_STATUSES

Every status a queued task can have, in lifecycle order.

```ts
const TASK_STATUSES: readonly ["pending", "running", "succeeded", "failed"]
```

`import { TASK_STATUSES } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L5)

### TaskBackend

Where enqueued tasks run: `immediate` runs them in-process right away, `database` queues them in
`knit_task` for a worker (`NUXT_KNIT_TASKS_BACKEND`).

```ts
type TaskBackend = 'immediate' | 'database';
```

`import { TaskBackend } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L12)

### TaskContext

The second argument of a task's `run(payload, ctx)`.

```ts
interface TaskContext {
    name: string;
    id: string | null;
    attempt: number;
    backend: TaskBackend;
    db: TaskDatabase;
    enqueue: <P>(task: string | KnitTask<P>, payload?: P, options?: EnqueueOptions) => Promise<TaskResultInfo>;
    log: (...args: unknown[]) => void;
    signal: AbortSignal;
}
```

`import { TaskContext } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` |  | Task name. |
| `id` | `string | null` |  | Queue row id (`null` for the immediate backend). |
| `attempt` | `number` |  | 1-based attempt number. |
| `backend` | `TaskBackend` |  | The backend this run came from. |
| `db` | `TaskDatabase` |  | Project database. Works both in Nitro and in `manage worker`/`runtask`. |
| `enqueue` | `<P>(task: string | KnitTask<P>, payload?: P, options?: EnqueueOptions) => Promise<TaskResultInfo>` |  | Enqueue follow-up tasks. |
| `log` | `(...args: unknown[]) => void` |  | Prefixed logger. |
| `signal` | `AbortSignal` |  | Aborted when the worker gives up on this run: the task's `timeout` passed, or the worker lost the task's lease. The run's result is ignored from then on; pass the signal to `fetch()` or check `signal.aborted` in long loops to stop early. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L36)

### TaskDatabase

The database handed to tasks: the merged project schema inside a Nuxt project.

```ts
type TaskDatabase = KnitTaskTypes extends {
    db: infer D;
} ? D : PgliteDatabase<Record<string, unknown>>;
```

`import { TaskDatabase } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L22)

### TaskDefinition

What `defineTask()` takes. `P` is the payload type, `R` the return type and `N` the literal name.

```ts
interface TaskDefinition<P = unknown, R = unknown, N extends string = string> {
    name: N;
    description?: string;
    schedule?: string;
    timezone?: string;
    schedulePayload?: P;
    maxAttempts?: number;
    retryDelay?: number;
    timeout?: number;
    run(payload: P, ctx: TaskContext): R | Promise<R>;
}
```

`import { TaskDefinition } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `N` |  | Unique name, conventionally `<app>.<action>`, e.g. `blog.word-count`. |
| `description?` | `string` |  | Shown by `manage tasks` and in Nitro DevTools. |
| `schedule?` | `string` |  | Cron expression (5 or 6 fields); the worker / Nitro scheduler enqueues the task on schedule. |
| `timezone?` | `string` |  | IANA time zone for `schedule` (default: the server's). |
| `schedulePayload?` | `P` |  | Payload passed to scheduled runs. |
| `maxAttempts?` | `number` |  | Attempts before the task is marked failed (default `knit.tasks.maxAttempts`). |
| `retryDelay?` | `number` |  | Base retry delay in seconds, doubled per attempt (default `knit.tasks.retryDelay`). |
| `timeout?` | `number` |  | Seconds one attempt may run (database backend). When it passes, the worker records the attempt as failed ("Timed out after N s"), retries or fails the task as usual, aborts `ctx.signal` and ignores whatever the run returns later. JavaScript can't stop the run itself. Default: no limit. |
| `run` | `(payload: P, ctx: TaskContext) => R | Promise<R>` |  | The work. Payload and return value must be JSON-serialisable. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L60)

### TaskOutcome

What `executeTask()` resolves with: the JSON result, or the error message and stack.

```ts
type TaskOutcome = {
    ok: true;
    result: unknown;
} | {
    ok: false;
    error: string;
};
```

`import { TaskOutcome } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/runner.ts#L80)

### TaskResultInfo

The state of an enqueued task, as `enqueue()` and `getTaskResult()` return it.
`R` is what the task returns and `N` its name. The result crossed a JSON boundary (dates are
strings) and is `null` until the task has succeeded.

```ts
interface TaskResultInfo<R = unknown, N extends string = string> {
    id: string | null;
    name: N;
    status: TaskStatus;
    attempts: number;
    result: unknown extends R ? unknown : KnitJson<R> | null;
    error: string | null;
    runAt: Date;
}
```

`import { TaskResultInfo } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string | null` |  | Queue row id (`null` for the immediate backend). |
| `name` | `N` |  | Task name. |
| `status` | `TaskStatus` |  | `pending`, `running`, `succeeded` or `failed`. |
| `attempts` | `number` |  | Attempts made so far. |
| `result` | `unknown extends R ? unknown : KnitJson<R> | null` |  | The task's return value after a JSON round trip; `null` until it has succeeded. |
| `error` | `string | null` |  | The last error (message and stack), or `null`. |
| `runAt` | `Date` |  | When the task is (or was) due to run. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L102)

### TaskResultOf

The outcome of a task known by name: `name` narrows `result` when `N` is a union.

```ts
type TaskResultOf<N extends string = KnitTaskName> = N extends unknown ? TaskResultInfo<KnitTaskResult<N>, N> : never;
```

`import { TaskResultOf } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/types.ts#L132)

### TaskRuntimeOptions

What `configureTasks()` takes.

```ts
interface TaskRuntimeOptions {
    backend: TaskBackend;
    db: () => QueueDatabase;
    maxAttempts: number;
    retryDelay: number;
    log?: (...args: unknown[]) => void;
}
```

`import { TaskRuntimeOptions } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `backend` | `TaskBackend` |  | `immediate` or `database`. |
| `db` | `() => QueueDatabase` |  | Lazily returns the project database. |
| `maxAttempts` | `number` |  | Default attempts per task. |
| `retryDelay` | `number` |  | Default base retry delay (seconds). |
| `log?` | `(...args: unknown[]) => void` |  | Receives task log lines (`ctx.log`) and failures. Default: Knit's logger, scope `tasks`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/runner.ts#L17)

### TaskStatus

A queued task's status: `pending`, `running`, `succeeded` or `failed`.

```ts
type TaskStatus = (typeof TASK_STATUSES)[number];
```

`import { TaskStatus } from '@knit-framework/core/tasks'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/schema.ts#L7)

### WorkerOptions

What `runWorker()` takes.

```ts
interface WorkerOptions {
    db: QueueDatabase;
    workerId?: string;
    leaseDuration?: number;
    sweepInterval?: number;
    staleAfter?: number;
    unknownTaskGrace?: number;
    pollInterval?: number;
    concurrency?: number;
    schedule?: boolean;
    burst?: boolean;
    signal?: AbortSignal;
    retryDelay?: number;
    log?: (...args: unknown[]) => void;
}
```

`import { WorkerOptions } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `db` | `QueueDatabase` |  | The database holding `knit_task`. |
| `workerId?` | `string` | `'${hostname}:${pid}:${random}' ('processWorkerId')` | Recorded in `locked_by` on claimed rows; requeueing after a crash relies on this format. |
| `leaseDuration?` | `number` | `120` | Lease on a claimed task, in seconds. The worker renews it every quarter of this while the task runs; when a worker dies, any other worker requeues its tasks once their lease has passed. |
| `sweepInterval?` | `number` | `30` | How often (seconds) this worker looks for interrupted tasks (expired leases, dead local processes) and requeues them, counting the attempt. |
| `staleAfter?` | `number` | `3600` | Rows claimed before Knit 0.7.1 have no lease: they count as interrupted once they have been running this many seconds (`knit.tasks.staleAfter`). |
| `unknownTaskGrace?` | `number` | `3600` | A task name no layer defines is put back for a minute at a time (another worker, e.g. a newer version mid-deploy, may know it) and failed once it is this many seconds old. |
| `pollInterval?` | `number` | `1000` | Poll interval in ms when the queue is empty (minimum 50). |
| `concurrency?` | `number` | `1` | Parallel task slots. |
| `schedule?` | `boolean` | `true` | Also run the cron scheduler. |
| `burst?` | `boolean` | `false` | Exit once the queue is empty instead of polling ("burst" mode). |
| `signal?` | `AbortSignal` |  | Abort to stop gracefully: running tasks finish, no new ones are claimed. |
| `retryDelay?` | `number` |  | Base retry delay (seconds) for tasks that don't set their own. |
| `log?` | `(...args: unknown[]) => void` |  | Receives one line per task run. Default: Knit's logger, scope `tasks`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L148)

### WorkerStats

Counts of what a `runWorker()` call processed.

```ts
interface WorkerStats {
    succeeded: number;
    failed: number;
    retried: number;
}
```

`import { WorkerStats } from '@knit-framework/core/tasks'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `succeeded` | `number` |  | Tasks that succeeded. |
| `failed` | `number` |  | Tasks that failed for good (no attempts left, or an unknown task name past its grace period). |
| `retried` | `number` |  | Failed attempts put back in the queue for a retry. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/tasks/worker.ts#L209)

## See also

- [API reference](index.md)
