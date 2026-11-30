import { asc, eq } from 'drizzle-orm'
import type { GroupDetail } from '../../../../../shared/auth'
import { authGroup, authGroupPermissions, authUserGroups, user } from '../../../../database/schema'

/** One group with its permission ids and members. */
export default defineEventHandler(async (event): Promise<GroupDetail> => {
  await requireAdminPermission(event, 'auth.view_group')
  const id = parseGroupId(getRouterParam(event, 'id'))
  const db = useDB()
  const [group] = await db.select({ id: authGroup.id, name: authGroup.name }).from(authGroup).where(eq(authGroup.id, id))
  if (!group) throw createError({ statusCode: 404, statusMessage: 'Group not found' })
  const perms = await db
    .select({ id: authGroupPermissions.permissionId })
    .from(authGroupPermissions)
    .where(eq(authGroupPermissions.groupId, id))
  const members = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(authUserGroups)
    .innerJoin(user, eq(user.id, authUserGroups.userId))
    .where(eq(authUserGroups.groupId, id))
    .orderBy(asc(user.email))
  return { ...group, permissionIds: perms.map(p => p.id), members }
})
