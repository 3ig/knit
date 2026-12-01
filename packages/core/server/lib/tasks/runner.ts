/**
 * Task execution and `enqueue()`. One runtime per process, configured by the Nitro plugin
 * (`knit-tasks.ts`) or by the CLI (`manage worker` / `manage runtask`).
 */
import { getTask, setNitroTaskRunner, type AnyTask } from './registry'
import { insertTask, rowToResult } from './queue'
import type { EnqueueArgs, EnqueueOptions, KnitDynamicString, KnitTask, KnitTaskName, KnitTaskPayload, KnitTaskResult, QueueDatabase, TaskBackend, TaskContext, TaskDatabase, TaskResultInfo } from './types'
import { formatLogArgs, getLogger } from '../logger'

const taskInfoLog = (...a: unknown[]): void => getLogger('tasks').info(formatLogArgs(a))
const taskErrorLog = (...a: unknown[]): void => getLogger('tasks').error(formatLogArgs(a))

export interface TaskRuntimeOptions {
  backend: TaskBackend
  /** Lazily returns the project database. */
  db: () => QueueDatabase
  /** Default attempts per task. */
  maxAttempts: number
  /** Default base retry delay (seconds). */
  retryDelay: number
  log?: (...args: unknown[]) => void
}

let runtime: TaskRuntimeOptions | undefined

export function configureTasks(options: TaskRuntimeOptions): void {
  runtime = options
  setNitroTaskRunner((task, payload) => enqueueAny(task, payload))
}

export function getTaskRuntime(): TaskRuntimeOptions {
  if (!runtime) throw new Error('[knit:tasks] Tasks are not set up in this process. Enqueue and run tasks from server code (requests, plugins), `pnpm manage runtask` or `pnpm manage worker`; a standalone script must call configureTasks() first.')
  return runtime
}

export function parseBackend(value: unknown, fallback: TaskBackend = 'immediate'): TaskBackend {
  return value === 'database' || value === 'immediate' ? value : fallback
}

function resolveTask(task: string | AnyTask): AnyTask {
  if (typeof task !== 'string') return task
  const found = getTask(task)
  if (!found) throw new Error(`Unknown task "${task}". Define it in a layer's server/tasks/*.ts.`)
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

export type TaskOutcome = { ok: true, result: unknown } | { ok: false, error: string }

/** Runs a task once, in this process. Never throws: failures come back as `{ ok: false }`. */
export async function executeTask(
  task: AnyTask,
  payload: unknown,
  meta: { id: string | null, attempt: number },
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
  }
  try {
    const result = await task.definition.run(jsonRoundTrip(payload), ctx)
    return { ok: true, result: jsonRoundTrip(result) }
  }
  catch (error) {
    return { ok: false, error: errorMessage(error) }
  }
}

function maxAttemptsFor(task: AnyTask, options: EnqueueOptions | undefined, rt: TaskRuntimeOptions): number {
  return Math.max(1, options?.maxAttempts ?? task.definition.maxAttempts ?? rt.maxAttempts)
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
    const row = await insertTask(rt.db(), { name, payload: data, runAt: options?.runAt, maxAttempts: maxAttemptsFor(resolved, options, rt) })
    return rowToResult(row)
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
