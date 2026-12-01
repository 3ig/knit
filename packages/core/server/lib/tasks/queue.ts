/** Database queue operations on `knit_task` (Postgres `FOR UPDATE SKIP LOCKED`). */
import { and, asc, eq, inArray, lt, lte, sql } from 'drizzle-orm'
import { knitTask, knitTaskSchedule, type KnitTaskRow, type TaskStatus } from './schema'
import type { QueueDatabase, TaskResultInfo } from './types'

export interface InsertTaskInput {
  name: string
  payload: unknown
  runAt?: Date | undefined
  maxAttempts: number
}

export async function insertTask(db: QueueDatabase, input: InsertTaskInput): Promise<KnitTaskRow> {
  const [row] = await db.insert(knitTask).values({
    id: crypto.randomUUID(),
    name: input.name,
    payload: input.payload ?? {},
    maxAttempts: Math.max(1, input.maxAttempts),
    ...(input.runAt ? { runAt: input.runAt } : {}),
  }).returning()
  return row!
}

/** Atomically claims the next due pending task (or returns null). */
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
 * Puts `running` tasks back in the queue (their worker died). Pass a cutoff to only requeue tasks
 * started before it; PGlite is single-process, so `manage worker` requeues everything on start.
 */
export async function requeueRunningTasks(db: QueueDatabase, startedBefore?: Date): Promise<number> {
  const rows = await db
    .update(knitTask)
    .set({ status: 'pending', lockedBy: null })
    .where(and(eq(knitTask.status, 'running'), startedBefore ? lt(knitTask.startedAt, startedBefore) : undefined))
    .returning({ id: knitTask.id })
  return rows.length
}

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
