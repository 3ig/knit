import { getAdminModel } from '../lib/admin'

/**
 * Every `/api/_admin/*` request requires admin access (a superuser, or staff with any permission),
 * and model routes require the matching model permission (GET: view, POST: add, PATCH: change,
 * DELETE: delete).
 */
export default defineEventHandler(async (event) => {
  if (!event.path.startsWith('/api/_admin')) return
  const session = await requireAdminAccess(event)

  const { slug, subpath } = parseAdminPath(event.path)
  const model = slug ? getAdminModel(slug) : undefined
  if (!model) return // the index (filtered per user), or an unknown model (404 from the handler)

  const action = adminActionForRequest(event.method, subpath)
  if (!effectiveAdminPermissions(session.access, model)[action]) {
    throw createError({
      statusCode: 403,
      statusMessage: `You do not have permission to ${action} ${model.config.labelPlural.toLowerCase()}`,
    })
  }
})
