/**
 * Organizations: the active organization a session acts in, resolved to the user's membership.
 * Framework-agnostic (no Nitro imports), so the CLI and unit tests use it too. The server resolves
 * it once per request (`requestActor(event).organization`, `ctx.organization` in policies).
 */
import { and, eq, ne } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { memberHasRole, ORGANIZATION_ROLES } from '../../shared/organizations'
import { member, organization } from '../database/schema'
import { ValidationError, type ActorOrganization, type ModelDatabase } from './models'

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

/**
 * What is wrong with a member's stored `role`, or `undefined`: it must be `owner`, `admin` or
 * `member` (several comma-separated), spelled exactly so. The sign-in library compares roles as
 * stored, so `Owner` would be a member who owns nothing.
 */
export function organizationRoleProblem(role: unknown): string | undefined {
  const parts = typeof role === 'string' ? role.split(',').map(part => part.trim()) : []
  if (parts.length && parts.every(part => (ORGANIZATION_ROLES as readonly string[]).includes(part))) return undefined
  return `Must be ${ORGANIZATION_ROLES.join(', ').replace(/, ([^,]+)$/, ' or $1')} (lowercase).`
}

/** Refused because an organization would be left without an owner. A 409 with the reason as its message. */
export class LastOwnerError extends Error {
  static readonly __h3_error__ = true
  readonly statusCode = 409
  readonly statusMessage: string
  readonly fatal = false
  readonly unhandled = false

  constructor(message = 'An organization needs at least one owner. Make another member an owner first.') {
    super(message)
    this.name = 'LastOwnerError'
    this.statusMessage = message
  }

  toJSON(): { message: string, statusCode: number, statusMessage: string } {
    return { message: this.message, statusCode: this.statusCode, statusMessage: this.statusMessage }
  }
}

/**
 * True when `organizationId` has an owner other than the member `exceptMemberId`. Locks the
 * organization's row first, so two changes that would each remove one of the last two owners can't
 * both pass. `db`: the transaction the write runs in.
 */
export async function organizationHasOtherOwner(db: ModelDatabase, organizationId: string, exceptMemberId: string): Promise<boolean> {
  await db.select({ id: organization.id }).from(organization).where(eq(organization.id, organizationId)).for('update')
  const others = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), ne(member.id, exceptMemberId)))
  return others.some(other => memberHasRole(other.role, 'owner'))
}

/**
 * The rules a member row keeps when it is written through `useModel(member)` (the admin's forms and
 * the members inline on an organization's form): a known role, and no organization left without an
 * owner by a demotion or a move to another organization. For `defineModelMeta(member, { clean })`.
 */
export async function cleanOrganizationMember(
  row: { id?: string | undefined, organizationId?: string | undefined, role?: string | undefined },
  context: { created: boolean, existing?: { id: string, organizationId: string, role: string } | undefined, db: ModelDatabase },
): Promise<void> {
  // Absent on create: the column's default (`member`) applies.
  const problem = row.role === undefined ? undefined : organizationRoleProblem(row.role)
  if (problem) throw new ValidationError({ role: problem })
  const existing = context.existing
  if (context.created || !existing || !memberHasRole(existing.role, 'owner')) return
  const stays = memberHasRole(row.role, 'owner') && (row.organizationId ?? existing.organizationId) === existing.organizationId
  if (!stays && !(await organizationHasOtherOwner(context.db, existing.organizationId, existing.id))) {
    throw new ValidationError({ role: 'This is the organization\'s only owner. Make another member an owner first.' })
  }
}

/**
 * Refuses (`LastOwnerError`) to delete an organization's only owner through `useModel(member)`. For
 * `signals.preDelete.connect(member, …)`. Deleting the organization itself still removes its members.
 */
export async function assertNotLastOwner(instance: { id: string, organizationId: string, role: string }, db: ModelDatabase): Promise<void> {
  if (!memberHasRole(instance.role, 'owner')) return
  if (!(await organizationHasOtherOwner(db, instance.organizationId, instance.id))) {
    throw new LastOwnerError('This is the organization\'s only owner. Make another member an owner first, or delete the organization.')
  }
}

/**
 * The rules an invitation keeps when it is changed through `useModel(invitation)`: who is invited,
 * where and as what are fixed once it exists (the emailed link says so), and the only status that
 * can be set by hand is `canceled`: accepting or rejecting is the invited user's move, and it
 * creates the membership. For `defineModelMeta(invitation, { clean })`.
 */
export function cleanOrganizationInvitation(
  row: { email?: string | undefined, role?: string | null | undefined, organizationId?: string | undefined, status?: string | undefined },
  context: { created: boolean, existing?: { email: string, role: string | null, organizationId: string, status: string } | undefined },
): void {
  const existing = context.existing
  if (context.created || !existing) return
  const issues: Record<string, string> = {}
  if (row.email !== undefined && row.email !== existing.email) issues['email'] = 'An invitation\'s email can\'t be changed. Cancel it and send a new one.'
  if (row.role !== undefined && (row.role ?? null) !== (existing.role ?? null)) issues['role'] = 'An invitation\'s role can\'t be changed. Cancel it and send a new one.'
  if (row.organizationId !== undefined && row.organizationId !== existing.organizationId) issues['organizationId'] = 'An invitation can\'t be moved to another organization.'
  if (row.status !== undefined && row.status !== existing.status && row.status !== 'canceled') {
    issues['status'] = 'The status can only be set to canceled here. Accepting or rejecting is done by the invited user.'
  }
  if (Object.keys(issues).length) throw new ValidationError(issues)
}
