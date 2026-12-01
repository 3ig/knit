/**
 * The dev bridge: while `pnpm dev` holds the embedded PGlite database (one process at a time), the
 * `manage` CLI asks the dev server instead of failing. The dev server writes `<dataDir>.dev.json`
 * (`DevBridgeInfo`) when it starts listening; requests carry its random token.
 */
import type { RecentError, RecentMail, RecentTaskRun } from '../server/lib/dev/recent'
import type { MigrationEntry } from '../server/lib/migrations'

export type { RecentError, RecentMail, RecentTaskRun }

export const DEV_BRIDGE_ROUTE = '/api/_knit/dev/migrations'

/** What the dev server did recently (server/lib/dev/recent.ts): `GET` each, newest first. */
export const DEV_BRIDGE_RECENT_ROUTES = {
  errors: '/api/_knit/dev/errors',
  outbox: '/api/_knit/dev/outbox',
  tasks: '/api/_knit/dev/tasks',
} as const
export const DEV_BRIDGE_TOKEN_HEADER = 'x-knit-dev-token'

/** `<dataDir>.dev.json`, next to PGlite's `<dataDir>.lock`. */
export function devBridgeFile(dataDir: string): string {
  return `${dataDir}.dev.json`
}

export interface DevBridgeInfo {
  url: string
  token: string
  pid: number
}

/** `GET` the route: migration state as the dev server sees it. */
export interface DevBridgeStatus {
  migrations: MigrationEntry[]
  /** `null` while the auth tables don't exist yet. */
  hasAdminUser: boolean | null
}

/** `POST` the route: applies pending migrations. */
export interface DevBridgeMigrateResult {
  applied: string[]
}

/** `GET /api/_knit/dev/errors`: recent server errors (5xx), newest first. */
export interface DevBridgeErrors {
  errors: RecentError[]
}

/** `GET /api/_knit/dev/outbox`: recent mail from every mailer, newest first. */
export interface DevBridgeOutbox {
  mail: RecentMail[]
}

/** One row of the `knit_task` queue (the database backend). */
export interface DevBridgeQueuedTask {
  id: string
  name: string
  status: string
  attempts: number
  maxAttempts: number
  runAt: string
  error: string | null
}

/** `GET /api/_knit/dev/tasks`: recent runs in the dev server, and the queue (database backend). */
export interface DevBridgeTasks {
  backend: 'immediate' | 'database'
  runs: RecentTaskRun[]
  /** Counts per status, with the database backend. */
  queue?: Record<string, number>
  /** Pending, running and failed rows (newest first, up to 50), with the database backend. */
  rows?: DevBridgeQueuedTask[]
}
