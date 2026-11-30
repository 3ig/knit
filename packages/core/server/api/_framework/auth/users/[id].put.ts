import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { ADMIN_ROLE, STAFF_ROLE, hasRole, withRole } from '../../../../../shared/auth'
import { authGroupPermissions, authUserGroups, authUserPermissions, user } from '../../../../database/schema'
import { setUserGroups, setUserPermissions } from '../../../../lib/permissions'

const bodySchema = z.object({
  groupIds: z.array(z.number().int().positive()).max(1000).optional(),
  permissionIds: z.array(z.number().int().positive()).max(5000).optional(),
  staff: z.boolean().optional(),
  superuser: z.boolean().optional(),
})

/**
 * Updates a user's staff/superuser status, groups and direct permissions.
 * Only superusers may change superuser status or edit superusers; nobody can demote themselves,
 * and non-superusers can only grant permissions (directly or via groups) they hold.
 */
export default defineEventHandler(async (event) => {
  const session = await requireAdminPermission(event, 'auth.change_user')
  const id = decodeURIComponent(getRouterParam(event, 'id') ?? '')
  const parsed = bodySchema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({ statusCode: 422, statusMessage: parsed.error.issues[0]?.message ?? 'Validation failed' })
  }
  const body = parsed.data
  const db = useDB()
  const [target] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.id, id))
  if (!target) throw createError({ statusCode: 404, statusMessage: 'User not found' })

  const actorIsSuperuser = session.access.isSuperuser
  const targetIsSuperuser = hasRole(target.role, ADMIN_ROLE)
  if (!actorIsSuperuser && (targetIsSuperuser || body.superuser !== undefined)) {
    throw createError({ statusCode: 403, statusMessage: 'Only superusers can change superusers.' })
  }
  if (target.id === session.user.id && (body.superuser === false || body.staff === false)) {
    throw createError({ statusCode: 400, statusMessage: 'You cannot remove your own admin access.' })
  }

  if (body.permissionIds) {
    const current = await db
      .select({ id: authUserPermissions.permissionId })
      .from(authUserPermissions)
      .where(eq(authUserPermissions.userId, id))
    const currentIds = new Set(current.map(c => c.id))
    await assertCanGrantPermissions(session.access, body.permissionIds.filter(p => !currentIds.has(p)))
  }
  if (body.groupIds && !actorIsSuperuser) {
    const current = await db.select({ id: authUserGroups.groupId }).from(authUserGroups).where(eq(authUserGroups.userId, id))
    const added = body.groupIds.filter(g => !current.some(c => c.id === g))
    if (added.length) {
      const granted = await db
        .select({ id: authGroupPermissions.permissionId })
        .from(authGroupPermissions)
        .where(inArray(authGroupPermissions.groupId, added))
      await assertCanGrantPermissions(session.access, granted.map(g => g.id))
    }
  }

  try {
    if (body.groupIds) await setUserGroups(db, id, body.groupIds)
    if (body.permissionIds) await setUserPermissions(db, id, body.permissionIds)
  }
  catch {
    throw createError({ statusCode: 422, statusMessage: 'One or more groups or permissions do not exist.' })
  }

  if (body.staff !== undefined || body.superuser !== undefined) {
    let role = target.role
    if (body.staff !== undefined) role = withRole(role, STAFF_ROLE, body.staff)
    if (body.superuser !== undefined) role = withRole(role, ADMIN_ROLE, body.superuser)
    if (hasRole(role, ADMIN_ROLE) || hasRole(role, STAFF_ROLE)) role = withRole(role, 'user', false)
    await db.update(user).set({ role }).where(eq(user.id, id))
  }
  return { ok: true }
})
