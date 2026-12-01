import { eq, or, sql } from 'drizzle-orm'
import pg from 'pg'
import type { SetupState } from '../../shared/setup'
import { user } from '../database/schema'
import { ADMIN_ROLE } from './auth'
import type { KnitDatabase } from './db'

/**
 * `role` holds `admin` in BetterAuth's comma-separated role list (`admin`, `staff, admin`, …),
 * matching `hasRole(role, 'admin')`.
 */
const ADMIN_ROLE_PATTERN = `(^|,)\\s*${ADMIN_ROLE}\\s*(,|$)`

/** True when at least one user carries the `admin` role. Stops at the first match. */
export async function hasAdminUser<T extends Record<string, unknown>>(db: KnitDatabase<T>): Promise<boolean> {
  const rows = await db.select({ one: sql<number>`1` }).from(user)
    .where(or(eq(user.role, ADMIN_ROLE), sql`${user.role} ~ ${ADMIN_ROLE_PATTERN}`))
    .limit(1)
  return rows.length > 0
}

/** `pg_advisory_lock(KEY_CLASS, KEY_ID)`: "KNIT" / 2, held while the first admin is created. */
const LOCK_CLASS = 0x4B4E4954
const SETUP_LOCK_ID = 2

/** PGlite is one connection in one process: a promise chain serialises setup there. */
let pgliteQueue: Promise<unknown> = Promise.resolve()

/**
 * Runs `create` only if no admin exists once the setup lock is held, so concurrent setup
 * requests create one admin between them. The lock is a Postgres advisory lock on a session of
 * its own (all instances), or an in-process queue on PGlite.
 * @returns What `create` returned, or `null` when an admin already existed.
 */
export async function createFirstAdmin<T extends Record<string, unknown>, R>(db: KnitDatabase<T>, create: () => Promise<R>): Promise<R | null> {
  const guarded = async (): Promise<R | null> => (await hasAdminUser(db)) ? null : create()
  if (db.$backend === 'pglite') {
    const run = pgliteQueue.then(guarded, guarded)
    pgliteQueue = run.catch(() => undefined)
    return run
  }
  // A session-level lock on a connection of its own (the direct URL, as for migrations): it
  // doesn't hold a pool connection while BetterAuth writes through the pool.
  const client = new pg.Client(db.$direct)
  await client.connect()
  try {
    await client.query('select pg_advisory_lock($1, $2)', [LOCK_CLASS, SETUP_LOCK_ID])
    try {
      return await guarded()
    }
    finally {
      await client.query('select pg_advisory_unlock($1, $2)', [LOCK_CLASS, SETUP_LOCK_ID])
    }
  }
  finally {
    await client.end()
  }
}

export async function authTablesExist<T extends Record<string, unknown>>(db: KnitDatabase<T>): Promise<boolean> {
  const { rows } = await db.execute<{ t: string | null }>(sql`select to_regclass('public.auth_user') as t`)
  return Boolean(rows[0]?.t)
}

export async function computeSetupState<T extends Record<string, unknown>>(
  db: KnitDatabase<T>,
  wizardAllowed: boolean,
): Promise<SetupState> {
  if (!(await authTablesExist(db))) return 'needs-migrations'
  if (await hasAdminUser(db)) return 'ready'
  return wizardAllowed ? 'needs-admin' : 'disabled'
}
