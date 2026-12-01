/**
 * The database-queue worker and the cron scheduler, shared by `manage worker` and the Nitro
 * server (in-process worker + Nitro `scheduledTasks`).
 */
import { hostname } from 'node:os'
import { Cron } from 'croner'
import { getTask, listTasks, type AnyTask } from './registry'
import { claimNextTask, claimScheduledRun, completeTask, failTask } from './queue'
import { enqueue, executeTask, getTaskRuntime } from './runner'
import type { QueueDatabase } from './types'
import { formatLogArgs, getLogger } from '../logger'

const taskInfoLog = (...a: unknown[]): void => getLogger('tasks').info(formatLogArgs(a))
const taskErrorLog = (...a: unknown[]): void => getLogger('tasks').error(formatLogArgs(a))

/** A cron scheduler made by `createScheduler()`. Call `tick()` about once a minute. */
export interface Scheduler {
  /** Enqueues every scheduled task with a run due in (lastTick, now]; returns their names. */
  tick: (now?: Date) => Promise<string[]>
}

/** Decides whether this process enqueues one scheduled run (see `claimScheduledRun`). */
export type ScheduleClaim = (name: string, runAt: Date) => Promise<boolean>

let warnedUnclaimed = false

/**
 * Default claim: a row in `knit_task_schedule`, so each run is enqueued once even when several
 * server instances (and `manage worker`) run the scheduler. Without the table (migrations not
 * applied yet) the run is enqueued anyway, with a warning.
 */
const databaseClaim: ScheduleClaim = async (name, runAt) => {
  try {
    return await claimScheduledRun(getTaskRuntime().db(), name, runAt, `${hostname()}:${process.pid}`)
  }
  catch (error) {
    if (!warnedUnclaimed) {
      warnedUnclaimed = true
      getLogger('tasks').withError(error).warn(
        'Could not record scheduled runs in knit_task_schedule (run `pnpm manage migrate`?). '
        + 'Scheduled tasks are enqueued by every process until then.',
      )
    }
    return true
  }
}

/**
 * Cron scheduler over the registered tasks. Runs missed while the process was down are skipped.
 * Each due run is claimed first (`claim`, default: the database), so it is enqueued once in total.
 */
export function createScheduler(start: Date = new Date(), claim: ScheduleClaim = databaseClaim): Scheduler {
  let last = start
  const crons = new Map<AnyTask, Cron>()
  const cronFor = (task: AnyTask): Cron | undefined => {
    const { schedule, timezone } = task.definition
    if (!schedule) return undefined
    let cron = crons.get(task)
    if (!cron) {
      cron = new Cron(schedule, { ...(timezone !== undefined ? { timezone } : {}), paused: true })
      crons.set(task, cron)
    }
    return cron
  }
  return {
    async tick(now = new Date()) {
      const since = last
      last = now
      const due: string[] = []
      for (const task of listTasks()) {
        const next = cronFor(task)?.nextRun(since)
        if (!next || next.getTime() > now.getTime()) continue
        try {
          if (!(await claim(task.definition.name, next))) continue
          due.push(task.definition.name)
          await enqueue(task, task.definition.schedulePayload ?? {})
        }
        catch (error) {
          (getTaskRuntime().log ?? taskErrorLog)(`[task ${task.definition.name}] could not be scheduled:`, error)
        }
      }
      return due
    },
  }
}

let processScheduler: Scheduler | undefined

/** Process-wide scheduler, started when the tasks runtime is configured (used by Nitro's scheduler task). */
/** @internal */
export function startProcessScheduler(start: Date = new Date()): Scheduler {
  processScheduler = createScheduler(start)
  return processScheduler
}

/**
 * Runs one tick of the process scheduler (Nitro's `knit:scheduler` task calls it every minute).
 * @internal
 */
export function runScheduledTick(now: Date = new Date()): Promise<string[]> {
  processScheduler ??= createScheduler(new Date(now.getTime() - 60_000))
  return processScheduler.tick(now)
}

/** What `runWorker()` takes. */
export interface WorkerOptions {
  /** The database holding `knit_task`. */
  db: QueueDatabase
  /**
   * Recorded in `locked_by` on claimed rows; requeueing after a crash relies on this format.
   * @default `${hostname}:${pid}`
   */
  workerId?: string
  /**
   * Poll interval in ms when the queue is empty (minimum 50).
   * @default 1000
   */
  pollInterval?: number
  /**
   * Parallel task slots.
   * @default 1
   */
  concurrency?: number
  /**
   * Also run the cron scheduler.
   * @default true
   */
  schedule?: boolean
  /**
   * Exit once the queue is empty instead of polling ("burst" mode).
   * @default false
   */
  burst?: boolean
  /** Abort to stop gracefully: running tasks finish, no new ones are claimed. */
  signal?: AbortSignal
  /** Base retry delay (seconds) for tasks that don't set their own. */
  retryDelay?: number
  /** Receives one line per task run. Default: Knit's logger, scope `tasks`. */
  log?: (...args: unknown[]) => void
}

/** Counts of what a `runWorker()` call processed. */
export interface WorkerStats {
  /** Tasks that succeeded. */
  succeeded: number
  /** Tasks that failed for good (no attempts left, or an unknown task name). */
  failed: number
  /** Failed attempts put back in the queue for a retry. */
  retried: number
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve()
    const timer = setTimeout(done, ms)
    function done(): void {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    signal?.addEventListener('abort', done, { once: true })
  })
}

/**
 * Processes the `knit_task` queue until `signal` aborts (or, in burst mode, until it is empty).
 * `pnpm manage worker` is built on it; the tasks runtime (`configureTasks()`) and the task registry
 * must be set up first. Resolves with what it processed.
 */
export async function runWorker(options: WorkerOptions): Promise<WorkerStats> {
  const log = options.log ?? taskInfoLog
  const workerId = options.workerId ?? `${hostname()}:${process.pid}`
  const pollInterval = Math.max(50, options.pollInterval ?? 1000)
  const stats: WorkerStats = { succeeded: 0, failed: 0, retried: 0 }
  const scheduler = options.schedule === false ? undefined : createScheduler()

  const processOne = async (): Promise<boolean> => {
    const row = await claimNextTask(options.db, workerId)
    if (!row) return false
    const task = getTask(row.name)
    if (!task) {
      await failTask(options.db, { ...row, maxAttempts: row.attempts }, `Unknown task "${row.name}" (not defined in any layer's server/tasks/).`, 0)
      stats.failed++
      log(`✖ ${row.name} (${row.id}): unknown task`)
      return true
    }
    const started = Date.now()
    const outcome = await executeTask(task, row.payload, { id: row.id, attempt: row.attempts, traceContext: row.traceContext })
    const ms = Date.now() - started
    if (outcome.ok) {
      await completeTask(options.db, row.id, outcome.result)
      stats.succeeded++
      log(`✔ ${row.name} (${row.id}) in ${ms}ms`)
    }
    else {
      const delay = task.definition.retryDelay ?? options.retryDelay ?? getTaskRuntime().retryDelay
      const updated = await failTask(options.db, row, outcome.error, delay)
      if (updated.status === 'pending') {
        stats.retried++
        log(`↻ ${row.name} (${row.id}) attempt ${row.attempts}/${row.maxAttempts} failed; retrying at ${updated.runAt.toISOString()}: ${outcome.error.split('\n')[0]}`)
      }
      else {
        stats.failed++
        log(`✖ ${row.name} (${row.id}) failed after ${row.attempts} attempt(s): ${outcome.error.split('\n')[0]}`)
      }
    }
    return true
  }

  let lastError = ''
  const slot = async (index: number): Promise<void> => {
    while (!options.signal?.aborted) {
      if (index === 0 && scheduler) {
        const due = await scheduler.tick()
        if (due.length) log(`⏰ scheduled: ${due.join(', ')}`)
      }
      let worked = false
      try {
        worked = await processOne()
      }
      catch (error) {
        // Log a repeating error (e.g. a missing table before `migrate`) once, not on every poll.
        const message = error instanceof Error ? error.message : String(error)
        if (message !== lastError) log('Worker error:', message)
        lastError = message
      }
      if (worked) continue
      if (options.burst) return
      await sleep(pollInterval, options.signal)
    }
  }

  const concurrency = Math.max(1, options.concurrency ?? 1)
  await Promise.all(Array.from({ length: concurrency }, (_, i) => slot(i)))
  return stats
}
