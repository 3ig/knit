import type { AdminModelMeta } from '../../../../shared/admin'
import { accessHasPerm, hardDeletePermission } from '../../../../shared/auth'

/** Field metadata plus the signed-in user's effective permissions (drives a read-only UI). */
export default defineEventHandler(async (event): Promise<AdminModelMeta> => {
  const { model, info } = resolveAdminModel(event)
  const access = await getAdminModelAccess(event, model)
  // Deleting for good (the trash's "Delete permanently") needs delete and `<app>.hard_delete_<model>`.
  const canHardDelete = Boolean(info.meta.softDelete) && access.delete && accessHasPerm(await getAuthAccess(event), hardDeletePermission(model.tableName))
  return { ...info.meta, permissions: toAdminPermissions(access), access, canHardDelete }
})
