import { eq } from 'drizzle-orm'
import type { UserAccessDetail } from '../../../../../shared/auth'
import { authUserGroups, authUserPermissions, user } from '../../../../database/schema'
import { resolveAccess } from '../../../../lib/permissions'

/** A user's groups, direct permissions and effective access. */
export default defineEventHandler(async (event): Promise<UserAccessDetail> => {
  await requireAdminPermission(event, 'auth.view_user')
  const id = decodeURIComponent(getRouterParam(event, 'id') ?? '')
  const db = useDB()
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
      emailVerified: user.emailVerified,
    })
    .from(user)
    .where(eq(user.id, id))
  if (!row) throw createError({ statusCode: 404, statusMessage: 'User not found' })
  const groups = await db.select({ id: authUserGroups.groupId }).from(authUserGroups).where(eq(authUserGroups.userId, id))
  const perms = await db
    .select({ id: authUserPermissions.permissionId })
    .from(authUserPermissions)
    .where(eq(authUserPermissions.userId, id))
  return {
    user: { ...row, banned: Boolean(row.banned) },
    groupIds: groups.map(g => g.id),
    permissionIds: perms.map(p => p.id),
    access: await resolveAccess(db, row),
  }
})
