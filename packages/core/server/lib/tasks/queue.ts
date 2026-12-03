/** Database queue operations on `knit_task` (Postgres `FOR UPDATE SKIP LOCKED`). */
import { and, asc, eq, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm'
import { knitTask, knitTaskSchedule, type KnitTaskRow, type TaskStatus } from './schema'
import type { QueueDatabase, TaskResultInfo } from './types'

/** @internal */
export interface InsertTaskInput {
  name: string
  payload: unknown
  runAt?: Date | undefined
  maxAttempts: number
  /** Trace context to continue when the task runs (`currentTraceCarrier()`). */
  traceContext?: Record<string, string> | undefined
}

/**
 * Inserts a pending `knit_task` row. `enqueue()` does this for the database backend.
 * @internal
 */
export async function insertTask(db: QueueDatabase, input: InsertTaskInput): Promise<KnitTaskRow> {
  const [row] = await db.insert(knitTask).values({
    id: crypto.randomUUID(),
    name: input.name,
    payload: input.payload ?? {},
    maxAttempts: Math.max(1, input.maxAttempts),
    ...(input.runAt ? { runAt: input.runAt } : {}),
    ...(input.traceContext ? { traceContext: input.traceContext } : {}),
  }).returning()
  return row!
}

/** @internal How long a claimed task's lease lasts by default, in seconds (the worker renews it while the task runs). */
export const DEFAULT_LEASE_SECONDS = 120

/** `now() + n seconds`, on the database clock (so hosts with skewed clocks agree). */
function inSeconds(seconds: number): SQL<Date> {
  return sql<Date>`now() + (${Math.max(1, Math.round(seconds))} * interval '1 second')`
}

/**
 * Atomically claims the next due pending task (or returns null) for `workerId`, with a lease of
 * `leaseSeconds` that the worker must renew (`renewTaskLease`) while the task runs.
 * @internal
 */
export async function claimNextTask(db: QueueDatabase, workerId: string, leaseSeconds: number = DEFAULT_LEASE_SECONDS): Promise<KnitTaskRow | null> {
  const next = db
    .select({ id: knitTask.id })
    .from(knitTask)
    .where(and(eq(knitTask.status, 'pending'), lte(knitTask.runAt, sql`now()`)))
    .orderBy(asc(knitTask.runAt), asc(knitTask.createdAt))
    .limit(1)
    .for('update', { skipLocked: true })
  const [row] = await db
    .update(knitTask)
    .set({
      status: 'running',
      attempts: sql`${knitTask.attempts} + 1`,
      startedAt: new Date(),
      lockedBy: workerId,
      lockedUntil: inSeconds(leaseSeconds),
      error: null,
    })
    .where(inArray(knitTask.id, next))
    .returning()
  return row ?? null
}

/** Only the worker holding the task, and only while it is running. */
function heldBy(row: Pick<KnitTaskRow, 'id' | 'lockedBy'>): SQL | undefined {
  return and(
    eq(knitTask.id, row.id),
    eq(knitTask.status, 'running'),
    row.lockedBy === null ? isNull(knitTask.lockedBy) : eq(knitTask.lockedBy, row.lockedBy),
  )
}

/**
 * Extends the lease of a task this worker is running. Resolves with false when the worker no
 * longer holds it (its lease expired and a sweep reclaimed it): stop treating the run as current.
 * @internal
 */
export async function renewTaskLease(db: QueueDatabase, row: Pick<KnitTaskRow, 'id' | 'lockedBy'>, leaseSeconds: number = DEFAULT_LEASE_SECONDS): Promise<boolean> {
  const rows = await db
    .update(knitTask)
    .set({ lockedUntil: inSeconds(leaseSeconds) })
    .where(heldBy(row))
    .returning({ id: knitTask.id })
  return rows.length > 0
}

/**
 * Marks a claimed task as succeeded with its result. Resolves with null, and changes nothing, when
 * the worker that claimed `row` (`row.lockedBy`) no longer holds it: its lease expired and the
 * task was requeued or failed meanwhile.
 * @internal
 */
export async function completeTask(db: QueueDatabase, row: Pick<KnitTaskRow, 'id' | 'lockedBy'>, result: unknown): Promise<KnitTaskRow | null> {
  const [updated] = await db
    .update(knitTask)
    .set({ status: 'succeeded', result: result ?? null, error: null, finishedAt: new Date(), lockedBy: null, lockedUntil: null })
    .where(heldBy(row))
    .returning()
  return updated ?? null
}

/**
 * Records a failure: back to `pending` with exponential backoff while attempts remain,
 * otherwise `failed`. Resolves with null, and changes nothing, when the worker that claimed `row`
 * no longer holds it (see `completeTask`).
 * @internal
 */
export async function failTask(db: QueueDatabase, row: KnitTaskRow, error: string, retryDelaySeconds: number): Promise<KnitTaskRow | null> {
  const retry = row.attempts < row.maxAttempts
  const delayMs = Math.max(0, retryDelaySeconds) * 1000 * 2 ** Math.max(0, row.attempts - 1)
  const [updated] = await db
    .update(knitTask)
    .set(retry
      ? { status: 'pending', error, runAt: new Date(Date.now() + delayMs), lockedBy: null, lockedUntil: null }
      : { status: 'failed', error, finishedAt: new Date(), lockedBy: null, lockedUntil: null })
    .where(heldBy(row))
    .returning()
  return updated ?? null
}

/**
 * Puts a claimed task back as `pending` in `delaySeconds`, without counting the attempt (a worker
 * that doesn't know the task, e.g. an old version during a rolling deploy). Resolves with null when
 * the worker no longer holds it.
 * @internal
 */
export async function deferTask(db: QueueDatabase, row: KnitTaskRow, delaySeconds: number, note: string): Promise<KnitTaskRow | null> {
  const [updated] = await db
    .update(knitTask)
    .set({
      status: 'pending',
      attempts: sql`greatest(${knitTask.attempts} - 1, 0)`,
      error: note,
      runAt: new Date(Date.now() + Math.max(0, delaySeconds) * 1000),
      lockedBy: null,
      lockedUntil: null,
    })
    .where(heldBy(row))
    .returning()
  return updated ?? null
}

/**
 * Releases running tasks whose worker is gone, counting the interrupted run as a failed attempt:
 * back to `pending` while attempts remain, `failed` otherwise (so a task that crashes its process
 * can't crash-loop the fleet). Only rows still `running` and matching `where` change, so two
 * sweeps racing each other release a task once.
 */
async function releaseInterrupted(db: QueueDatabase, where: SQL | undefined): Promise<{ id: string, status: TaskStatus }[]> {
  const exhausted = sql`${knitTask.attempts} >= ${knitTask.maxAttempts}`
  return db
    .update(knitTask)
    .set({
      status: sql<TaskStatus>`case when ${exhausted} then 'failed' else 'pending' end`,
      error: sql<string>`'Worker stopped while running (attempt ' || ${knitTask.attempts} || ' of ' || ${knitTask.maxAttempts} || ')'`,
      finishedAt: sql<Date | null>`case when ${exhausted} then now() else ${knitTask.finishedAt} end`,
      runAt: sql<Date>`case when ${exhausted} then ${knitTask.runAt} else now() end`,
      lockedBy: null,
      lockedUntil: null,
    })
    .where(and(eq(knitTask.status, 'running'), where))
    .returning({ id: knitTask.id, status: knitTask.status })
}

/** A `locked_by` value split into host and pid (`host:pid` before 0.7.1, `host:pid:random` since). */
export function parseWorkerId(lockedBy: string): { host: string, pid: number } | null {
  const parts = lockedBy.split(':')
  // host:pid:random, or the older host:pid.
  for (const tail of [2, 1]) {
    if (parts.length <= tail) continue
    const pid = Number(parts[parts.length - tail])
    if (Number.isInteger(pid) && pid > 0 && (tail === 1 || /^[0-9a-f]+$/i.test(parts[parts.length - 1]!))) {
      return { host: parts.slice(0, parts.length - tail).join(':'), pid }
    }
  }
  return null
}

/** Worker ids in use by `runWorker()` calls in this process (they are not interrupted). */
const localWorkerIds = new Set<string>()

/** @internal */
export function trackLocalWorker(workerId: string): () => void {
  localWorkerIds.add(workerId)
  return () => localWorkerIds.delete(workerId)
}

/**
 * @internal
 * Releases tasks interrupted by a dead worker, and only those:
 * - tasks whose lease (`locked_until`) has expired: their worker, on any host, stopped renewing it;
 * - tasks claimed by a process on this host that no longer runs (`alive` says so), or by an earlier
 *   process with this process's pid (after a container restart the new process often gets the same
 *   pid, e.g. 1);
 * - rows without a lease (claimed before Knit 0.7.1) running since before `staleBefore`.
 *
 * Each release counts as a failed attempt: the task goes back to `pending`, or becomes `failed`
 * ("Worker stopped while running (attempt N of M)") once it has used all its attempts. Safe to call
 * from every instance at any time: a task a live worker holds stays where it is. Every worker
 * (`runWorker`) calls it periodically; `pnpm manage worker` and the server also call it on start.
 * Resolves with the number of tasks released (requeued or failed).
 * @param options `host`: this machine's hostname; `alive(pid)`: whether a local process still runs;
 *   `staleBefore`: rows without a lease started before this are released wherever they run.
 */
export async function requeueInterruptedTasks(
  db: QueueDatabase,
  options: { host: string, alive: (pid: number) => boolean, staleBefore: Date },
): Promise<number> {
  const running = await db
    .select({ id: knitTask.id, lockedBy: knitTask.lockedBy })
    .from(knitTask)
    .where(eq(knitTask.status, 'running'))
  const dead = running.filter((row) => {
    if (!row.lockedBy || localWorkerIds.has(row.lockedBy)) return false
    const owner = parseWorkerId(row.lockedBy)
    if (!owner || owner.host !== options.host) return false
    // Our own pid but not one of our worker ids: an earlier process that had the same pid.
    return owner.pid === process.pid || !options.alive(owner.pid)
  }).map(row => row.id)
  const released = await releaseInterrupted(db, or(
    lt(knitTask.lockedUntil, sql`now()`),
    and(isNull(knitTask.lockedUntil), lt(knitTask.startedAt, options.staleBefore)),
    dead.length ? inArray(knitTask.id, dead) : undefined,
  ))
  return released.length
}

/**
 * @internal
 * Puts every running task (or those started before `startedBefore`) back in the queue, whoever runs
 * them, without counting the attempt. Use only when no other worker can be running; workers use
 * `requeueInterruptedTasks`.
 */
export async function requeueRunningTasks(db: QueueDatabase, startedBefore?: Date): Promise<number> {
  const rows = await db
    .update(knitTask)
    .set({ status: 'pending', lockedBy: null, lockedUntil: null })
    .where(and(eq(knitTask.status, 'running'), startedBefore ? lt(knitTask.startedAt, startedBefore) : undefined))
    .returning({ id: knitTask.id })
  return rows.length
}

/**
 * Reads one `knit_task` row by id. Apps use the `getTaskResult(id)` server utility instead.
 * @internal
 */
export async function getTaskRow(db: QueueDatabase, id: string): Promise<KnitTaskRow | null> {
  const [row] = await db.select().from(knitTask).where(eq(knitTask.id, id)).limit(1)
  return row ?? null
}

/** Counts per status, e.g. for `manage worker` start-up output. */
export async function queueStats(db: QueueDatabase): Promise<Record<TaskStatus, number>> {
  const rows = await db
    .select({ status: knitTask.status, count: sql<number>`count(*)::int` })
    .from(knitTask)
    .groupBy(knitTask.status)
  const stats: Record<TaskStatus, number> = { pending: 0, running: 0, succeeded: 0, failed: 0 }
  for (const r of rows) stats[r.status] = Number(r.count)
  return stats
}

/**
 * Converts a `knit_task` row to the `TaskResultInfo` that `enqueue()` returns.
 * @internal
 */
export function rowToResult(row: KnitTaskRow): TaskResultInfo {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    attempts: row.attempts,
    result: row.result,
    error: row.error,
    runAt: row.runAt,
  }
}

/** How long claimed scheduled runs are remembered (older rows are pruned). */
const SCHEDULE_RETENTION_MS = 7 * 24 * 3600 * 1000

/**
 * Claims one scheduled run (`name` due at `runAt`): true for exactly one caller across every
 * process sharing the database, false for the rest. Prunes old claims as it goes.
 * @internal
 */
export async function claimScheduledRun(db: QueueDatabase, name: string, runAt: Date, claimedBy: string): Promise<boolean> {
  const rows = await db.insert(knitTaskSchedule)
    .values({ name, runAt, claimedBy })
    .onConflictDoNothing()
    .returning({ name: knitTaskSchedule.name })
  if (rows.length && runAt.getUTCMinutes() === 0) {
    await db.delete(knitTaskSchedule).where(lt(knitTaskSchedule.runAt, new Date(runAt.getTime() - SCHEDULE_RETENTION_MS)))
  }
  return rows.length > 0
}
