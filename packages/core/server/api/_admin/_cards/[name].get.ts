import type { AdminCardDataResponse } from '../../../../shared/admin'
import { getDashboardCard } from '../../../lib/admin'

/**
 * A dashboard card's data: runs its `data` loader as the signed-in admin.
 * `GET /api/_admin/_cards/:name` (the admin guard has checked admin access; the card's
 * `permission` is checked here).
 */
export default defineEventHandler(async (event): Promise<AdminCardDataResponse> => {
  const name = getRouterParam(event, 'name') ?? ''
  const card = getDashboardCard(name)
  if (!card) throw createError({ statusCode: 404, statusMessage: `Unknown dashboard card "${name}"` })
  if (card.permission) await requirePermission(event, card.permission)
  if (!card.data) return { data: null }
  setResponseHeader(event, 'cache-control', 'no-store')
  return { data: (await card.data(await adminRequestContext(event))) ?? null }
})
