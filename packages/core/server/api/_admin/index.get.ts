import { count } from 'drizzle-orm'
import type { AdminIndexResponse } from '../../../shared/admin'
import { getAdminModels } from '../../lib/admin'
import { introspectModel } from '../../lib/admin/introspect'
import { errorHint, isMissingTableError } from '../../lib/logger/hints'

/**
 * Registered models grouped by app label, with row counts.
 * Only models the user may view are listed, each with their effective permissions.
 */
export default defineEventHandler(async (event): Promise<AdminIndexResponse> => {
  const db = useDB()
  const authAccess = await getAuthAccess(event)
  const groups = new Map<string, AdminIndexResponse['groups'][number]>()

  for (const model of getAdminModels()) {
    const access = effectiveAdminPermissions(authAccess, model)
    if (!access.view) continue
    const { meta } = introspectModel(model)
    // A model registered before its migration exists must not take the whole dashboard down.
    let rows = 0
    let unmigrated = false
    try {
      // Counted within the user's row-level scope, like the list.
      const [row] = await db.select({ value: count() }).from(model.table).where(await adminScope(event, model.table))
      rows = row?.value ?? 0
    }
    catch (error) {
      if (!isMissingTableError(error)) throw error
      unmigrated = true
      useLogger('admin').warn(`Admin model "${meta.slug}" has no table yet. ${errorHint(error) ?? ''}`.trim())
    }
    const group = groups.get(meta.group) ?? { name: meta.group, models: [] }
    group.models.push({
      slug: meta.slug,
      icon: meta.icon,
      label: meta.label,
      labelPlural: meta.labelPlural,
      count: rows,
      ...(unmigrated ? { unmigrated } : {}),
      permissions: toAdminPermissions(access),
      access,
    })
    groups.set(meta.group, group)
  }

  return { groups: [...groups.values()] }
})
