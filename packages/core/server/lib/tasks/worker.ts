/**
 * The database-queue worker and the cron scheduler, shared by `manage worker` and the Nitro
 * server (in-process worker + Nitro `scheduledTasks`).
 */
import { hostname } from 'node:os'
import { Cron } from 'croner'
import { getTask, listTasks, type AnyTask } from './registry'
import { claimNextTask, claimScheduledRun, completeTask, DEFAULT_LEASE_SECONDS, deferTask, failTask, renewTaskLease, requeueInterruptedTasks, trackLocalWorker } from './queue'
import type { KnitTaskRow } from './schema'
import { enqueue, executeTask, getTaskRuntime, insertTaskRow, type TaskOutcome } from './runner'
import type { QueueDatabase } from './types'
import { formatLogArgs, getLogger } from '../logger'

const taskInfoLog = (...a: unknown[]): void => getLogger('tasks').info(formatLogArgs(a))
const taskErrorLog = (...a: unknown[]): void => getLogger('tasks').error(formatLogArgs(a))

/** @internal A cron scheduler made by `createScheduler()`. Call `tick()` about once a minute. */
export interface Scheduler {
  /** Enqueues every scheduled task with a run due in (lastTick, now]; returns their names. */
  tick: (now?: Date) => Promise<string[]>
}

/** @internal Decides whether this process enqueues one scheduled run (see `claimScheduledRun`). */
export type ScheduleClaim = (name: string, runAt: Date) => Promise<boolean>

/**
 * @internal
 * This process's worker id, `host:pid:random`: recorded in `locked_by` on claimed tasks and in
 * `claimed_by` on scheduled runs. The random part tells a restarted process that got the same pid
 * (pid 1 in a container) from the one that died.
 */
export const processWorkerId = `${hostname()}:${process.pid}:${crypto.randomUUID().slice(0, 8)}`

/** True for "relation does not exist" (Postgres `42P01`, PGlite too), anywhere in the cause chain. */
export function isMissingTableError(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; e && typeof e === 'object' && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { code?: unknown }).code === '42P01') return true
    const message = (e as { message?: unknown }).message
    if (typeof message === 'string' && /relation "[^"]*" does not exist/.test(message)) return true
  }
  return false
}

let warnedUnclaimed = false

function warnUnclaimed(error: unknown): void {
  if (warnedUnclaimed) return
  warnedUnclaimed = true
  getLogger('tasks').withError(error).warn(
    'Could not record scheduled runs in knit_task_schedule (run `pnpm manage migrate`?). '
    + 'Scheduled tasks are enqueued by every process until then.',
  )
}

/**
 * Default: claims the run in `knit_task_schedule` and, on the database backend, inserts the task in
 * the same transaction, so a run is enqueued exactly once even with several server instances (and
 * `manage worker`), and a failed insert releases the claim instead of losing the run. Without the
 * table (migrations not applied yet) the run is enqueued anyway, with a warning; any other error
 * skips the run and is logged.
 */
async function claimAndEnqueue(task: AnyTask, runAt: Date): Promise<boolean> {
  const rt = getTaskRuntime()
  const name = task.definition.name
  const payload = task.definition.schedulePayload ?? {}
  try {
    if (rt.backend === 'database') {
      return await rt.db().transaction(async (tx) => {
        const db = tx as unknown as QueueDatabase
        if (!(await claimScheduledRun(db, name, runAt, processWorkerId))) return false
        await insertTaskRow(db, task, payload)
        return true
      })
    }
    if (!(await claimScheduledRun(rt.db(), name, runAt, processWorkerId))) return false
  }
  catch (error) {
    if (!isMissingTableError(error)) throw error
    warnUnclaimed(error)
  }
  await enqueue(task, payload)
  return true
}

/**
 * @internal
 * Cron scheduler over the registered tasks. Runs missed while the process was down are skipped.
 * Each due run is claimed first, so it is enqueued once in total: by default in the database, in
 * the same transaction as the enqueue; with a custom `claim`, by that function, before enqueueing.
 */
export function createScheduler(start: Date = new Date(), claim?: ScheduleClaim): Scheduler {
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
          if (claim) {
            if (!(await claim(task.definition.name, next))) continue
            due.push(task.definition.name)
            await enqueue(task, task.definition.schedulePayload ?? {})
          }
          else if (await claimAndEnqueue(task, next)) {
            due.push(task.definition.name)
          }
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
   * @default `${hostname}:${pid}:${random}` (`processWorkerId`)
   */
  workerId?: string
  /**
   * Lease on a claimed task, in seconds. The worker renews it every quarter of this while the task
   * runs; when a worker dies, any other worker requeues its tasks once their lease has passed.
   * @default 120
   */
  leaseDuration?: number
  /**
   * How often (seconds) this worker looks for interrupted tasks (expired leases, dead local
   * processes) and requeues them, counting the attempt.
   * @default 30
   */
  sweepInterval?: number
  /**
   * Rows claimed before Knit 0.7.1 have no lease: they count as interrupted once they have been
   * running this many seconds (`knit.tasks.staleAfter`).
   * @default 3600
   */
  staleAfter?: number
  /**
   * A task name no layer defines is put back for a minute at a time (another worker, e.g. a newer
   * version mid-deploy, may know it) and failed once it is this many seconds old.
   * @default 3600
   */
  unknownTaskGrace?: number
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
  /** Tasks that failed for good (no attempts left, or an unknown task name past its grace period). */
  failed: number
  /** Failed attempts put back in the queue for a retry. */
  retried: number
}

/** Seconds an unknown task waits before a worker tries it again. */
const UNKNOWN_TASK_RETRY_SECONDS = 60

/** @internal Whether a process on this host still runs (`EPERM`: it runs, as another user). */
export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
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
  const workerId = options.workerId ?? processWorkerId
  const pollInterval = Math.max(50, options.pollInterval ?? 1000)
  const lease = Math.max(1, options.leaseDuration ?? DEFAULT_LEASE_SECONDS)
  const sweepEvery = Math.max(1, options.sweepInterval ?? 30) * 1000
  const staleAfter = options.staleAfter ?? 3600
  const unknownGrace = options.unknownTaskGrace ?? 3600
  const stats: WorkerStats = { succeeded: 0, failed: 0, retried: 0 }
  const scheduler = options.schedule === false ? undefined : createScheduler()
  const untrack = trackLocalWorker(workerId)
  const first = (error: string): string => error.split('\n')[0] ?? ''

  const unknownTask = async (row: KnitTaskRow): Promise<void> => {
    const age = Date.now() - row.createdAt.getTime()
    const message = `Unknown task "${row.name}": no layer's server/tasks/ defines it in this worker (${workerId}).`
    if (age < unknownGrace * 1000) {
      // Maybe a newer (or older) version of the app knows it: a rolling deploy runs both for a while.
      const delay = Math.min(UNKNOWN_TASK_RETRY_SECONDS, Math.max(1, unknownGrace - age / 1000))
      await deferTask(options.db, row, delay, `${message} Retrying in ${Math.round(delay)} s; it fails ${Math.round(unknownGrace / 60)} minutes after it was enqueued.`)
      log(`… ${row.name} (${row.id}): unknown task here; retrying in ${Math.round(delay)}s`)
      return
    }
    const updated = await failTask(options.db, { ...row, maxAttempts: row.attempts }, `${message} Gave up ${Math.round(unknownGrace / 60)} minutes after it was enqueued: deploy the task's code and retry it from the admin, or delete the row.`, 0)
    if (updated) stats.failed++
    log(`✖ ${row.name} (${row.id}): unknown task, failed after the grace period`)
  }

  const run = async (task: AnyTask, row: KnitTaskRow): Promise<TaskOutcome | 'lost'> => {
    const controller = new AbortController()
    let lost = false
    // Heartbeat: keep the lease while the task runs.
    const heartbeat = setInterval(() => {
      renewTaskLease(options.db, row, lease).then((held) => {
        if (held || lost) return
        lost = true
        controller.abort(new Error('Lost the task lease'))
        log(`⚠ ${row.name} (${row.id}): lost its lease (another worker took over or it was released); its result will be ignored`)
      }, (error: unknown) => {
        log(`⚠ ${row.name} (${row.id}): could not renew its lease:`, error instanceof Error ? error.message : String(error))
      })
    }, Math.max(250, (lease * 1000) / 4))
    heartbeat.unref?.()
    const timeout = task.definition.timeout
    let timer: ReturnType<typeof setTimeout> | undefined
    let outcome: TaskOutcome
    try {
      const execution = executeTask(task, row.payload, { id: row.id, attempt: row.attempts, traceContext: row.traceContext, signal: controller.signal })
      outcome = !timeout || timeout <= 0
        ? await execution
        : await Promise.race([execution, new Promise<TaskOutcome>((resolve) => {
            timer = setTimeout(() => {
              controller.abort(new Error(`Timed out after ${timeout} s`))
              resolve({ ok: false, error: `Timed out after ${timeout} s (attempt ${row.attempts} of ${row.maxAttempts}); the run was abandoned and anything it returns later is ignored.` })
            }, timeout * 1000)
          })])
    }
    finally {
      clearInterval(heartbeat)
      if (timer) clearTimeout(timer)
    }
    return lost ? 'lost' : outcome
  }

  const processOne = async (): Promise<boolean> => {
    const row = await claimNextTask(options.db, workerId, lease)
    if (!row) return false
    const task = getTask(row.name)
    if (!task) {
      await unknownTask(row)
      return true
    }
    const started = Date.now()
    const outcome = await run(task, row)
    const ms = Date.now() - started
    if (outcome === 'lost') {
      log(`⚠ ${row.name} (${row.id}) finished after losing its lease; result discarded`)
      return true
    }
    if (outcome.ok) {
      if (!(await completeTask(options.db, row, outcome.result))) {
        log(`⚠ ${row.name} (${row.id}) finished in ${ms}ms but no longer held its lease; result discarded`)
        return true
      }
      stats.succeeded++
      log(`✔ ${row.name} (${row.id}) in ${ms}ms`)
    }
    else {
      const delay = task.definition.retryDelay ?? options.retryDelay ?? getTaskRuntime().retryDelay
      const updated = await failTask(options.db, row, outcome.error, delay)
      if (!updated) {
        log(`⚠ ${row.name} (${row.id}) failed but no longer held its lease; outcome discarded: ${first(outcome.error)}`)
      }
      else if (updated.status === 'pending') {
        stats.retried++
        log(`↻ ${row.name} (${row.id}) attempt ${row.attempts}/${row.maxAttempts} failed; retrying at ${updated.runAt.toISOString()}: ${first(outcome.error)}`)
      }
      else {
        stats.failed++
        log(`✖ ${row.name} (${row.id}) failed after ${row.attempts} attempt(s): ${first(outcome.error)}`)
      }
    }
    return true
  }

  let lastSweep = 0
  const sweep = async (): Promise<void> => {
    if (Date.now() - lastSweep < sweepEvery) return
    lastSweep = Date.now()
    const released = await requeueInterruptedTasks(options.db, {
      host: hostname(),
      alive: processAlive,
      staleBefore: new Date(Date.now() - staleAfter * 1000),
    })
    if (released) log(`↻ released ${released} interrupted task(s) (worker stopped or lease expired)`)
  }

  let lastError = ''
  const report = (error: unknown): void => {
    // Log a repeating error (e.g. a missing table before `migrate`) once, not on every poll.
    const message = error instanceof Error ? error.message : String(error)
    if (message !== lastError) log('Worker error:', message)
    lastError = message
  }
  const slot = async (index: number): Promise<void> => {
    while (!options.signal?.aborted) {
      if (index === 0) {
        try {
          await sweep()
          if (scheduler) {
            const due = await scheduler.tick()
            if (due.length) log(`⏰ scheduled: ${due.join(', ')}`)
          }
        }
        catch (error) {
          report(error)
        }
      }
      let worked = false
      try {
        worked = await processOne()
      }
      catch (error) {
        report(error)
      }
      if (worked) continue
      if (options.burst) return
      await sleep(pollInterval, options.signal)
    }
  }

  const concurrency = Math.max(1, options.concurrency ?? 1)
  try {
    await Promise.all(Array.from({ length: concurrency }, (_, i) => slot(i)))
  }
  finally {
    untrack()
  }
  return stats
}
