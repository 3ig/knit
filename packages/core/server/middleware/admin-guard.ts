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
  // The index (filtered per user), or a model the admin doesn't serve: unknown, or an organization
  // model while organizations are off (404 from the handler).
  if (!model || !adminModelEnabled(model)) return

  const action = adminActionForRequest(event.method, subpath)
  const granted = effectiveAdminPermissions(session.access, model)
  // Checking a form's related rows writes nothing, and the add form does it as well as the change form.
  if (subpath === '_validate_related' && (granted.add || granted.change)) return
  if (!granted[action]) {
    throw createError({
      statusCode: 403,
      statusMessage: `You do not have permission to ${action} ${model.config.labelPlural.toLowerCase()}`,
    })
  }
})
