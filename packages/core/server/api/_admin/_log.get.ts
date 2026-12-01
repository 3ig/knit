import { z } from 'zod'
import type { AdminLogResponse } from '../../../shared/admin'
import { getAdminModels } from '../../lib/admin'
import { readAdminLog } from '../../lib/admin/log'

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
  model: z.string().max(100).optional(),
})

/**
 * Recent admin actions (the dashboard's list). Staff see entries only for the models they may view:
 * an entry names the object it changed, so it must not reach someone who can't see that model.
 */
export default defineEventHandler(async (event): Promise<AdminLogResponse> => {
  const query = await getValidatedQuery(event, querySchema.parse)
  const { access } = await requireAdminAccess(event)
  const models = access.isSuperuser
    ? undefined
    : getAdminModels().filter(model => effectiveAdminPermissions(access, model).view).map(model => model.slug)
  const filter = {
    ...(query.model !== undefined ? { model: query.model } : {}),
    ...(models ? { models } : {}),
  }
  return { entries: await readAdminLog(useAdminDB(), filter, query.limit) }
})
