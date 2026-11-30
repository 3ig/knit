import type { AdminLogResponse } from '../../../../../shared/admin'
import { readAdminLog } from '../../../../lib/admin/log'

/** Change history of one object (Django: the "History" page). Works for deleted objects too. */
export default defineEventHandler(async (event): Promise<AdminLogResponse> => {
  const { info } = resolveAdminModel(event)
  const id = parseAdminId(event, info.primaryColumn)
  return { entries: await readAdminLog(useAdminDB(), { model: info.meta.slug, objectId: id }, 200) }
})
