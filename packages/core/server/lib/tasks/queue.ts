/** Database queue operations on `knit_task` (Postgres `FOR UPDATE SKIP LOCKED`). */
import { and, asc, eq, inArray, lt, lte, sql } from 'drizzle-orm'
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

/**
 * Atomically claims the next due pending task (or returns null).
 * @internal
 */
export async function claimNextTask(db: QueueDatabase, workerId: string): Promise<KnitTaskRow | null> {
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
      error: null,
    })
    .where(inArray(knitTask.id, next))
    .returning()
  return row ?? null
}

/**
 * Marks a claimed task as succeeded with its result.
 * @internal
 */
export async function completeTask(db: QueueDatabase, id: string, result: unknown): Promise<KnitTaskRow> {
  const [row] = await db
    .update(knitTask)
    .set({ status: 'succeeded', result: result ?? null, error: null, finishedAt: new Date(), lockedBy: null })
    .where(eq(knitTask.id, id))
    .returning()
  return row!
}

/**
 * Records a failure: back to `pending` with exponential backoff while attempts remain,
 * otherwise `failed`.
 * @internal
 */
export async function failTask(db: QueueDatabase, row: KnitTaskRow, error: string, retryDelaySeconds: number): Promise<KnitTaskRow> {
  const retry = row.attempts < row.maxAttempts
  const delayMs = Math.max(0, retryDelaySeconds) * 1000 * 2 ** Math.max(0, row.attempts - 1)
  const [updated] = await db
    .update(knitTask)
    .set(retry
      ? { status: 'pending', error, runAt: new Date(Date.now() + delayMs), lockedBy: null }
      : { status: 'failed', error, finishedAt: new Date(), lockedBy: null })
    .where(eq(knitTask.id, row.id))
    .returning()
  return updated!
}

/**
 * Puts tasks interrupted by a dead worker back in the queue, and only those: tasks claimed by a
 * process on this host that no longer runs (`alive` says so), and tasks that have been running since
 * before `staleBefore` (their worker, on any host, is assumed gone). Safe to call from every
 * instance at startup: a task another live instance is running stays where it is. Resolves with
 * the number of tasks requeued.
 *
 * `pnpm manage worker` and the server call it on start; call it yourself only from a custom worker
 * process.
 * @param options `host`: this machine's hostname; `alive(pid)`: whether a local process still runs;
 *   `staleBefore`: tasks started before this are requeued wherever they run.
 */
export async function requeueInterruptedTasks(
  db: QueueDatabase,
  options: { host: string, alive: (pid: number) => boolean, staleBefore: Date },
): Promise<number> {
  const running = await db
    .select({ id: knitTask.id, lockedBy: knitTask.lockedBy, startedAt: knitTask.startedAt })
    .from(knitTask)
    .where(eq(knitTask.status, 'running'))
  const ids = running.filter((row) => {
    if (row.startedAt && row.startedAt < options.staleBefore) return true
    const cut = row.lockedBy?.lastIndexOf(':') ?? -1
    if (!row.lockedBy || cut === -1 || row.lockedBy.slice(0, cut) !== options.host) return false
    const pid = Number(row.lockedBy.slice(cut + 1))
    return Number.isInteger(pid) && pid !== process.pid && !options.alive(pid)
  }).map(row => row.id)
  if (!ids.length) return 0
  const rows = await db
    .update(knitTask)
    .set({ status: 'pending', lockedBy: null })
    .where(and(eq(knitTask.status, 'running'), inArray(knitTask.id, ids)))
    .returning({ id: knitTask.id })
  return rows.length
}

/**
 * Puts every running task (or those started before `startedBefore`) back in the queue, whoever runs
 * them. Use only when no other worker can be running; startup code uses `requeueInterruptedTasks`.
 */
export async function requeueRunningTasks(db: QueueDatabase, startedBefore?: Date): Promise<number> {
  const rows = await db
    .update(knitTask)
    .set({ status: 'pending', lockedBy: null })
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
