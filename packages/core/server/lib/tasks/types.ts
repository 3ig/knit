import type { PgliteDatabase } from 'drizzle-orm/pglite'
import type { KnitJson, KnitTaskName, KnitTaskResult } from '../../../shared/knit-types'
import type { TaskStatus } from './schema'

export type { TaskStatus }
export type { KnitDynamicString, KnitJson, KnitTaskName, KnitTaskPayload, KnitTaskResult, KnitTasks } from '../../../shared/knit-types'

/**
 * Where enqueued tasks run: `immediate` runs them in-process right away, `database` queues them in
 * `knit_task` for a worker (`NUXT_KNIT_TASKS_BACKEND`).
 */
export type TaskBackend = 'immediate' | 'database'

/**
 * Augmented by the generated `knit-platform.d.ts` with `{ db: Knit.Database }`, so
 * `ctx.db` in task files is typed with the merged project schema.
 * @internal
 */
export interface KnitTaskTypes {}

/** The database handed to tasks: the merged project schema inside a Nuxt project. */
export type TaskDatabase = KnitTaskTypes extends { db: infer D } ? D : PgliteDatabase<Record<string, unknown>>

/** What queue operations need: any PGlite Drizzle instance (the schema is irrelevant to them). */
export type QueueDatabase = PgliteDatabase<Record<string, unknown>>

/** Options for `enqueue()` and `ctx.enqueue()`. */
export interface EnqueueOptions {
  /** Earliest time the task may run. */
  runAt?: Date
  /** Override the task's `maxAttempts`. */
  maxAttempts?: number
}

/** The second argument of a task's `run(payload, ctx)`. */
export interface TaskContext {
  /** Task name. */
  name: string
  /** Queue row id (`null` for the immediate backend). */
  id: string | null
  /** 1-based attempt number. */
  attempt: number
  /** The backend this run came from. */
  backend: TaskBackend
  /** Project database. Works both in Nitro and in `manage worker`/`runtask`. */
  db: TaskDatabase
  /** Enqueue follow-up tasks. */
  enqueue: <P>(task: string | KnitTask<P>, payload?: P, options?: EnqueueOptions) => Promise<TaskResultInfo>
  /** Prefixed logger. */
  log: (...args: unknown[]) => void
  /**
   * Aborted when the worker gives up on this run: the task's `timeout` passed, or the worker lost
   * the task's lease. The run's result is ignored from then on; pass the signal to `fetch()` or
   * check `signal.aborted` in long loops to stop early.
   */
  signal: AbortSignal
}

/** What `defineTask()` takes. `P` is the payload type, `R` the return type and `N` the literal name. */
export interface TaskDefinition<P = unknown, R = unknown, N extends string = string> {
  /** Unique name, conventionally `<app>.<action>`, e.g. `blog.word-count`. */
  name: N
  /** Shown by `manage tasks` and in Nitro DevTools. */
  description?: string
  /** Cron expression (5 or 6 fields); the worker / Nitro scheduler enqueues the task on schedule. */
  schedule?: string
  /** IANA time zone for `schedule` (default: the server's). */
  timezone?: string
  /** Payload passed to scheduled runs. */
  schedulePayload?: P
  /** Attempts before the task is marked failed (default `knit.tasks.maxAttempts`). */
  maxAttempts?: number
  /** Base retry delay in seconds, doubled per attempt (default `knit.tasks.retryDelay`). */
  retryDelay?: number
  /**
   * Seconds one attempt may run (database backend). When it passes, the worker records the attempt
   * as failed ("Timed out after N s"), retries or fails the task as usual, aborts `ctx.signal` and
   * ignores whatever the run returns later. JavaScript can't stop the run itself. Default: no limit.
   */
  timeout?: number
  /** The work. Payload and return value must be JSON-serialisable. */
  run(payload: P, ctx: TaskContext): R | Promise<R>
}

/** A defined task. Also a valid Nitro task (`meta` + `run(event)`), so Nitro DevTools can run it. */
export interface KnitTask<P = unknown, R = unknown, N extends string = string> {
  /** Always `'knit-task'`; how Knit recognises task exports. */
  readonly kind: 'knit-task'
  /** The object passed to `defineTask()`. */
  readonly definition: TaskDefinition<P, R, N>
  /** Name and description, in the shape Nitro expects. */
  readonly meta: { name: string, description?: string | undefined }
  /** Nitro's entry point: enqueues the task with `event.payload` and resolves with the outcome. */
  run(event: { payload?: Record<string, unknown> }): Promise<{ result: TaskResultInfo }>
}

/**
 * The state of an enqueued task, as `enqueue()` and `getTaskResult()` return it.
 * `R` is what the task returns and `N` its name. The result crossed a JSON boundary (dates are
 * strings) and is `null` until the task has succeeded.
 */
export interface TaskResultInfo<R = unknown, N extends string = string> {
  /** Queue row id (`null` for the immediate backend). */
  id: string | null
  /** Task name. */
  name: N
  /** `pending`, `running`, `succeeded` or `failed`. */
  status: TaskStatus
  /** Attempts made so far. */
  attempts: number
  /** The task's return value after a JSON round trip; `null` until it has succeeded. */
  result: unknown extends R ? unknown : KnitJson<R> | null
  /** The last error (message and stack), or `null`. */
  error: string | null
  /** When the task is (or was) due to run. */
  runAt: Date
}

/**
 * `enqueue('name', …)`'s remaining arguments. The payload may be left out when the task accepts
 * `{}` (what a missing payload becomes) or `undefined`.
 */
export type EnqueueArgs<P> = unknown extends P
  ? [payload?: unknown, options?: EnqueueOptions]
  : Record<never, never> extends P
    ? [payload?: P, options?: EnqueueOptions]
    : undefined extends P
      ? [payload?: P, options?: EnqueueOptions]
      : [payload: P, options?: EnqueueOptions]

/** The outcome of a task known by name: `name` narrows `result` when `N` is a union. */
export type TaskResultOf<N extends string = KnitTaskName> = N extends unknown ? TaskResultInfo<KnitTaskResult<N>, N> : never

