/**
 * Task execution and `enqueue()`. One runtime per process, configured by the Nitro plugin
 * (`knit-tasks.ts`) or by the CLI (`manage worker` / `manage runtask`).
 */
import { getTask, setNitroTaskRunner, type AnyTask } from './registry'
import { insertTask, rowToResult } from './queue'
import type { EnqueueArgs, EnqueueOptions, KnitDynamicString, KnitTask, KnitTaskName, KnitTaskPayload, KnitTaskResult, QueueDatabase, TaskBackend, TaskContext, TaskDatabase, TaskResultInfo } from './types'
import { formatLogArgs, getLogger } from '../logger'
import { knitError } from '../../../shared/errors'
import { recordRecent } from '../dev/recent'
import { currentTraceCarrier, withSpan } from '../telemetry'

const taskInfoLog = (...a: unknown[]): void => getLogger('tasks').info(formatLogArgs(a))
const taskErrorLog = (...a: unknown[]): void => getLogger('tasks').error(formatLogArgs(a))

/** @internal What `configureTasks()` takes. */
export interface TaskRuntimeOptions {
  /** `immediate` or `database`. */
  backend: TaskBackend
  /** Lazily returns the project database. */
  db: () => QueueDatabase
  /** Default attempts per task. */
  maxAttempts: number
  /** Default base retry delay (seconds). */
  retryDelay: number
  /** Receives task log lines (`ctx.log`) and failures. Default: Knit's logger, scope `tasks`. */
  log?: (...args: unknown[]) => void
}

let runtime: TaskRuntimeOptions | undefined

/**
 * Sets up the task runtime for this process: the backend, the database and the retry defaults.
 * The server and `pnpm manage worker` / `runtask` call it for you; call it yourself in a test or
 * a standalone script before `enqueue()`. A later call replaces the earlier one.
 * @example
 * configureTasks({ backend: 'immediate', db: () => t.db, maxAttempts: 1, retryDelay: 1 })
 * const info = await enqueue(wordCount, { postId: 1 })
 */
export function configureTasks(options: TaskRuntimeOptions): void {
  runtime = options
  setNitroTaskRunner((task, payload) => enqueueAny(task, payload))
}

/**
 * The runtime set by `configureTasks()`; throws `KNIT_E1701` when there is none.
 * @internal
 */
export function getTaskRuntime(): TaskRuntimeOptions {
  if (!runtime) throw knitError('KNIT_E1701', '[knit:tasks] Tasks are not set up in this process. Enqueue and run tasks from server code (requests, plugins), `pnpm manage runtask` or `pnpm manage worker`; a standalone script must call configureTasks() first.')
  return runtime
}

/**
 * Reads a backend name from config, falling back for anything unknown.
 * @internal
 */
export function parseBackend(value: unknown, fallback: TaskBackend = 'immediate'): TaskBackend {
  return value === 'database' || value === 'immediate' ? value : fallback
}

function resolveTask(task: string | AnyTask): AnyTask {
  if (typeof task !== 'string') return task
  const found = getTask(task)
  if (!found) throw knitError('KNIT_E1702', `Unknown task "${task}". Define it in a layer's server/tasks/*.ts.`)
  return found
}

/** Payloads and results cross a JSON boundary in every backend. */
function jsonRoundTrip(value: unknown): unknown {
  return value === undefined ? null : JSON.parse(JSON.stringify(value)) as unknown
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.stack ?? error.message
  return String(error)
}

/** What `executeTask()` resolves with: the JSON result, or the error message and stack. */
export type TaskOutcome = { ok: true, result: unknown } | { ok: false, error: string }

/** Runs a task once, in this process. Never throws: failures come back as `{ ok: false }`. */
export async function executeTask(
  task: AnyTask,
  payload: unknown,
  meta: { id: string | null, attempt: number, traceContext?: Record<string, string> | null | undefined, signal?: AbortSignal | undefined },
): Promise<TaskOutcome> {
  const rt = getTaskRuntime()
  const name = task.definition.name
  const ctx: TaskContext = {
    name,
    id: meta.id,
    attempt: meta.attempt,
    backend: rt.backend,
    // Lazy, so tasks that never touch the database don't open it. QueueDatabase is the same PGlite
    // Drizzle instance; TaskDatabase only adds the project schema type.
    get db() {
      return rt.db() as unknown as TaskDatabase
    },
    enqueue: (next, nextPayload, options) => enqueueAny(next as string | AnyTask, nextPayload, options),
    log: (...args) => (rt.log ?? taskInfoLog)(`[task ${name}]`, ...args),
    signal: meta.signal ?? new AbortController().signal,
  }
  const started = Date.now()
  const record = (outcome: TaskOutcome): TaskOutcome => {
    recordRecent('tasks', { time: new Date(started).toISOString(), name, id: meta.id, attempt: meta.attempt, ok: outcome.ok, ms: Date.now() - started, ...(outcome.ok ? {} : { error: outcome.error }) })
    return outcome
  }
  // A span per run; a queued task continues the trace of the request that enqueued it.
  return withSpan(`task ${name}`, { 'knit.task.name': name, 'knit.task.id': meta.id ?? undefined, 'knit.task.attempt': meta.attempt, 'knit.task.backend': rt.backend }, async (span) => {
    try {
      const result = await task.definition.run(jsonRoundTrip(payload), ctx)
      return record({ ok: true, result: jsonRoundTrip(result) })
    }
    catch (error) {
      span?.recordException(error instanceof Error ? error : String(error))
      span?.setStatus({ code: 2, message: error instanceof Error ? error.message : String(error) })
      return record({ ok: false, error: errorMessage(error) })
    }
  }, { kind: 'consumer', ...(meta.traceContext ? { parent: meta.traceContext } : {}) })
}

function maxAttemptsFor(task: AnyTask, options: EnqueueOptions | undefined, rt: TaskRuntimeOptions): number {
  return Math.max(1, options?.maxAttempts ?? task.definition.maxAttempts ?? rt.maxAttempts)
}

/**
 * Inserts a `knit_task` row for `task` into `db` (which may be a transaction), with the same
 * defaults as `enqueue()` on the database backend.
 * @internal
 */
export async function insertTaskRow(db: QueueDatabase, task: AnyTask, payload: unknown, options?: EnqueueOptions): Promise<TaskResultInfo> {
  const rt = getTaskRuntime()
  const row = await insertTask(db, { name: task.definition.name, payload: jsonRoundTrip(payload ?? {}), runAt: options?.runAt, maxAttempts: maxAttemptsFor(task, options, rt), traceContext: currentTraceCarrier() })
  return rowToResult(row)
}

/**
 * Enqueues a task.
 * - `immediate` backend: runs it now, in this process, once, and returns the outcome. A future
 *   `runAt` schedules an in-memory timer instead (not durable; use the database backend for that).
 * - `database` backend: inserts a `knit_task` row for a worker and returns it as `pending`.
 *
 * By name, the payload and the result are typed from the task's `defineTask()` and a string
 * literal must be a registered name (inside a project; elsewhere, e.g. the CLI, names are plain
 * strings). A task object, or a name computed at runtime (a non-literal `string`), works as well.
 *
 * @signature function enqueue(task: KnitTaskName | KnitTask, payload?, options?: EnqueueOptions): Promise<TaskResultInfo>
 * @example
 * const info = await enqueue('blog.word-count', { postId: post.id })
 * info.result?.words // typed from the task; null until it has succeeded
 *
 * // Run in an hour, with more retries than the task's default
 * await enqueue(wordCount, { postId: post.id }, { runAt: new Date(Date.now() + 3_600_000), maxAttempts: 5 })
 */
export function enqueue<const N extends KnitTaskName>(task: N, ...args: EnqueueArgs<KnitTaskPayload<N>>): Promise<TaskResultInfo<KnitTaskResult<N>, N>>
export function enqueue<P, R, N extends string>(task: KnitTask<P, R, N>, payload?: P, options?: EnqueueOptions): Promise<TaskResultInfo<R, N>>
export function enqueue<S extends string>(task: KnitDynamicString<S>, payload?: unknown, options?: EnqueueOptions): Promise<TaskResultInfo>
export function enqueue(task: string | AnyTask, payload?: unknown, options?: EnqueueOptions): Promise<TaskResultInfo> {
  return enqueueAny(task, payload, options)
}

/** `enqueue()` without the compile-time name check (the task context and the Nitro runner use it). */
async function enqueueAny(task: string | AnyTask, payload?: unknown, options?: EnqueueOptions): Promise<TaskResultInfo> {
  const rt = getTaskRuntime()
  const resolved = resolveTask(task)
  const name = resolved.definition.name
  const data = jsonRoundTrip(payload ?? {})
  const runAt = options?.runAt ?? new Date()

  if (rt.backend === 'database') {
    return withSpan(`enqueue ${name}`, { 'knit.task.name': name }, () => insertTaskRow(rt.db(), resolved, data, options), { kind: 'producer' })
  }

  const delay = runAt.getTime() - Date.now()
  if (delay > 0) {
    const timer = setTimeout(() => {
      void executeTask(resolved, data, { id: null, attempt: 1 }).then((outcome) => {
        if (!outcome.ok) (rt.log ?? taskErrorLog)(`[task ${name}] failed:`, outcome.error)
      })
    }, delay)
    timer.unref?.()
    return { id: null, name, status: 'pending', attempts: 0, result: null, error: null, runAt }
  }

  const outcome = await executeTask(resolved, data, { id: null, attempt: 1 })
  if (!outcome.ok) (rt.log ?? taskErrorLog)(`[task ${name}] failed:`, outcome.error)
  return {
    id: null,
    name,
    status: outcome.ok ? 'succeeded' : 'failed',
    attempts: 1,
    result: outcome.ok ? outcome.result : null,
    error: outcome.ok ? null : outcome.error,
    runAt,
  }
}
