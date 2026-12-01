import { z } from 'zod'
import type { AdminLogResponse } from '../../../shared/admin'
import { readAdminLog } from '../../lib/admin/log'

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
  model: z.string().max(100).optional(),
})

/** Recent admin actions across every model (Django: the dashboard's "Recent actions"). */
export default defineEventHandler(async (event): Promise<AdminLogResponse> => {
  const query = await getValidatedQuery(event, querySchema.parse)
  return { entries: await readAdminLog(useAdminDB(), query.model !== undefined ? { model: query.model } : {}, query.limit) }
})
