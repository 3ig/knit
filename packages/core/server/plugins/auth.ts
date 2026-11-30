import type { AdminIndexResponse, AdminModelMeta } from '../../shared/admin'
import type { AuthAccess } from '../../shared/auth'
import { getAdminModel } from '../lib/admin'
import { configureMail, mailSettingsFrom } from '../lib/mail'

function isIndexResponse(body: unknown): body is AdminIndexResponse {
  return typeof body === 'object' && body !== null && Array.isArray((body as AdminIndexResponse).groups)
}

function isModelMeta(body: unknown): body is AdminModelMeta {
  return typeof body === 'object' && body !== null
    && typeof (body as AdminModelMeta).slug === 'string'
    && Array.isArray((body as AdminModelMeta).fields)
}

/** Index: hide models the user can't view; per model, narrow `permissions` and add `access`. */
function narrowIndex(body: AdminIndexResponse, access: AuthAccess): AdminIndexResponse {
  const groups = body.groups
    .map(group => ({
      ...group,
      models: group.models.flatMap((entry) => {
        const model = getAdminModel(entry.slug)
        if (!model) return []
        const effective = effectiveAdminPermissions(access, model)
        return effective.view ? [{ ...entry, permissions: toAdminPermissions(effective), access: effective }] : []
      }),
    }))
    .filter(group => group.models.length > 0)
  return { ...body, groups }
}

function narrowMeta(body: AdminModelMeta, access: AuthAccess): AdminModelMeta {
  const model = getAdminModel(body.slug)
  if (!model) return body
  const effective = effectiveAdminPermissions(access, model)
  return { ...body, permissions: toAdminPermissions(effective), access: effective } as AdminModelMeta
}

/**
 * Auth & email bootstrap:
 * - configures the mailers from `runtimeConfig.mail` (NUXT_MAIL_*)
 * - creates the permissions of every registered admin model once the database is ready
 * - rewrites admin metadata so `permissions` reflect the current user (the UI goes read-only
 *   where the user lacks add/change/delete) and exposes `access: { view, add, change, delete }`
 */
export default defineNitroPlugin((nitroApp) => {
  configureMail(mailSettingsFrom(useRuntimeConfig().mail))

  usePermissionsSynced().catch((error: unknown) => {
    console.warn('[knit:auth] Could not sync permissions yet:', error instanceof Error ? error.message : error)
  })

  nitroApp.hooks.hook('beforeResponse', (event, response) => {
    if (event.method !== 'GET' || !event.path.startsWith('/api/_admin')) return
    const access = event.context.authSession?.access
    if (!access) return
    const { slug, subpath } = parseAdminPath(event.path)
    if (!slug && isIndexResponse(response.body)) response.body = narrowIndex(response.body, access)
    else if (slug && subpath === '_meta' && isModelMeta(response.body)) response.body = narrowMeta(response.body, access)
  })
})
