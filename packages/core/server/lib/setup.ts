import { isNotNull, sql } from 'drizzle-orm'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import type { SetupState } from '../../shared/setup'
import { user } from '../database/schema'
import { ADMIN_ROLE, hasRole } from './auth'

/** True when at least one user carries the `admin` role. */
export async function hasAdminUser<T extends Record<string, unknown>>(db: PgliteDatabase<T>): Promise<boolean> {
  const rows = await db.select({ role: user.role }).from(user).where(isNotNull(user.role))
  return rows.some(r => hasRole(r.role, ADMIN_ROLE))
}

export async function authTablesExist<T extends Record<string, unknown>>(db: PgliteDatabase<T>): Promise<boolean> {
  const { rows } = await db.execute<{ t: string | null }>(sql`select to_regclass('public.auth_user') as t`)
  return Boolean(rows[0]?.t)
}

export async function computeSetupState<T extends Record<string, unknown>>(
  db: PgliteDatabase<T>,
  wizardAllowed: boolean,
): Promise<SetupState> {
  if (!(await authTablesExist(db))) return 'needs-migrations'
  if (await hasAdminUser(db)) return 'ready'
  return wizardAllowed ? 'needs-admin' : 'disabled'
}
