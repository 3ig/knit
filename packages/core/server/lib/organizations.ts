/**
 * Organizations: the active organization a session acts in, resolved to the user's membership.
 * Framework-agnostic (no Nitro imports), so the CLI and unit tests use it too. The server resolves
 * it once per request (`requestActor(event).organization`, `ctx.organization` in policies).
 */
import { and, eq } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { member } from '../database/schema'
import type { ActorOrganization } from './models'

/**
 * The organization `userId` acts in when their session's active organization is
 * `activeOrganizationId`, with their role there; `null` without one, or when they are not a member
 * (any more) of it.
 * @param db Any pg-core database.
 * @param userId The signed-in user's id.
 * @param activeOrganizationId The session's `activeOrganizationId`.
 */
export async function resolveActorOrganization<TSchema extends Record<string, unknown>>(
  db: PgDatabase<PgQueryResultHKT, TSchema>,
  userId: string | null | undefined,
  activeOrganizationId: string | null | undefined,
): Promise<ActorOrganization | null> {
  if (!userId || !activeOrganizationId) return null
  const [row] = await db
    .select({ id: member.organizationId, role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, activeOrganizationId), eq(member.userId, userId)))
    .limit(1)
  return row ? { id: row.id, role: row.role } : null
}

/** The `activeOrganizationId` of a BetterAuth session row (absent on sessions from before organizations). */
export function activeOrganizationIdOf(session: { session?: unknown } | null | undefined): string | null {
  const row = session?.session as { activeOrganizationId?: unknown } | undefined
  return typeof row?.activeOrganizationId === 'string' && row.activeOrganizationId ? row.activeOrganizationId : null
}
