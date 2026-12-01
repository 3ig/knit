import { accessHasPerm, type PermissionInfo } from '../../../../shared/auth'
import { listPermissions } from '../../../lib/permissions'

/** Every permission (for the group/user permission pages). */
export default defineEventHandler(async (event): Promise<PermissionInfo[]> => {
  const session = await requireAdminAccess(event)
  if (!accessHasPerm(session.access, 'auth.view_group') && !accessHasPerm(session.access, 'auth.view_user')) {
    throw createError({ statusCode: 403, statusMessage: 'Permission required: auth.view_group or auth.view_user' })
  }
  await usePermissionsSynced()
  return listPermissions(useDB())
})
