/** `knit_task`: the database task queue (Django 6.0 Tasks, DatabaseBackend). */
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

export const TASK_STATUSES = ['pending', 'running', 'succeeded', 'failed'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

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
    lockedBy: text('locked_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  t => [index('knit_task_status_run_at_idx').on(t.status, t.runAt)],
)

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
