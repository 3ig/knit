/** `knit_task`: the database task queue. */
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

/** Every status a queued task can have, in lifecycle order. */
export const TASK_STATUSES = ['pending', 'running', 'succeeded', 'failed'] as const
/** A queued task's status: `pending`, `running`, `succeeded` or `failed`. */
export type TaskStatus = (typeof TASK_STATUSES)[number]

/**
 * The `knit_task` table behind the `database` backend: one row per enqueued task, with its
 * payload, status, attempts, result and error.
 */
export const knitTask = pgTable(
  'knit_task',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    payload: jsonb('payload').notNull().default({}),
    status: text('status', { enum: TASK_STATUSES }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    result: jsonb('result'),
    error: text('error'),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** The worker running the task (`host:pid:random`), while it is `running`. */
    lockedBy: text('locked_by'),
    /**
     * Lease: the running worker renews it while the task runs. Once it has passed, any worker's
     * sweep treats the task as interrupted. `NULL` on rows claimed before Knit 0.7.1
     * (`startedAt` + `staleAfter` applies to those).
     */
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    /** W3C trace context of the request that enqueued it, so the run joins that trace (OpenTelemetry). */
    traceContext: jsonb('trace_context').$type<Record<string, string>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  t => [index('knit_task_status_run_at_idx').on(t.status, t.runAt)],
)

/** A row of `knit_task`. */
export type KnitTaskRow = typeof knitTask.$inferSelect

/**
 * `knit_task_schedule`: one row per scheduled run (task name + the cron time it was due). Every
 * process runs the scheduler; inserting this row is how exactly one of them claims each run.
 */
export const knitTaskSchedule = pgTable(
  'knit_task_schedule',
  {
    name: text('name').notNull(),
    runAt: timestamp('run_at', { withTimezone: true }).notNull(),
    claimedBy: text('claimed_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [primaryKey({ columns: [t.name, t.runAt] }), index('knit_task_schedule_run_at_idx').on(t.runAt)],
)
