import type { AdminModelMeta } from '../../../../shared/admin'

/** Field metadata plus the signed-in user's effective permissions (drives a read-only UI). */
export default defineEventHandler(async (event): Promise<AdminModelMeta> => {
  const { model, info } = resolveAdminModel(event)
  const access = await getAdminModelAccess(event, model)
  return { ...info.meta, permissions: toAdminPermissions(access), access }
})
