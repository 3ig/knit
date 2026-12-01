import type { PgliteDatabase } from 'drizzle-orm/pglite'
import type { TaskStatus } from './schema'

export type { TaskStatus }

export type TaskBackend = 'immediate' | 'database'

/**
 * Augmented by the generated `framework-platform.d.ts` with `{ db: Framework.Database }`, so
 * `ctx.db` in task files is typed with the merged project schema.
 */
export interface KnitTaskTypes {}

/** The database handed to tasks: the merged project schema inside a Nuxt project. */
export type TaskDatabase = KnitTaskTypes extends { db: infer D } ? D : PgliteDatabase<Record<string, unknown>>

/** What queue operations need: any PGlite Drizzle instance (the schema is irrelevant to them). */
export type QueueDatabase = PgliteDatabase<Record<string, unknown>>

export interface EnqueueOptions {
  /** Earliest time the task may run (Django `run_after`). */
  runAt?: Date
  /** Override the task's `maxAttempts`. */
  maxAttempts?: number
}

export interface TaskContext {
  /** Task name. */
  name: string
  /** Queue row id (`null` for the immediate backend). */
  id: string | null
  /** 1-based attempt number. */
  attempt: number
  backend: TaskBackend
  /** Project database. Works both in Nitro and in `manage worker`/`runtask`. */
  db: TaskDatabase
  /** Enqueue follow-up tasks. */
  enqueue: <P>(task: string | KnitTask<P>, payload?: P, options?: EnqueueOptions) => Promise<TaskResultInfo>
  /** Prefixed logger. */
  log: (...args: unknown[]) => void
}

export interface TaskDefinition<P = unknown, R = unknown> {
  /** Unique name, conventionally `<app>.<action>`, e.g. `blog.word-count`. */
  name: string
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
  /** The work. Payload and return value must be JSON-serialisable. */
  run(payload: P, ctx: TaskContext): R | Promise<R>
}

/** A defined task. Also a valid Nitro task (`meta` + `run(event)`), so Nitro DevTools can run it. */
export interface KnitTask<P = unknown, R = unknown> {
  readonly kind: 'knit-task'
  readonly definition: TaskDefinition<P, R>
  readonly meta: { name: string, description?: string | undefined }
  run(event: { payload?: Record<string, unknown> }): Promise<{ result: TaskResultInfo }>
}

export interface TaskResultInfo {
  /** Queue row id (`null` for the immediate backend). */
  id: string | null
  name: string
  status: TaskStatus
  attempts: number
  result: unknown
  error: string | null
  runAt: Date
}
