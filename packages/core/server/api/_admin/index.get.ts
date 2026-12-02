import { count } from 'drizzle-orm'
import type { AdminIndexGroup, AdminIndexResponse } from '../../../shared/admin'
import { accessHasPerm } from '../../../shared/auth'
import { ORGANIZATION_TABLES } from '../../../shared/organizations'
import { getAdminModels, getAdminPages, getDashboardCards } from '../../lib/admin'
import { introspectModel } from '../../lib/admin/introspect'
import { errorHint, isMissingTableError } from '../../lib/logger/hints'

/**
 * Registered models grouped by app label, with row counts, plus the custom pages and dashboard
 * cards. Only models the user may view, and pages and cards whose permission they hold, are listed.
 */
export default defineEventHandler(async (event): Promise<AdminIndexResponse> => {
  const db = useDB()
  const authAccess = await getAuthAccess(event)
  const groups = new Map<string, AdminIndexGroup>()
  const group = (name: string): AdminIndexGroup => {
    const found = groups.get(name) ?? { name, models: [], pages: [] }
    groups.set(name, found)
    return found
  }

  // Organizations, members and invitations are listed only while organizations are on.
  const organizations = useKnitConfig().knit.auth.organizations.enabled
  for (const model of getAdminModels()) {
    const access = effectiveAdminPermissions(authAccess, model)
    if (!access.view) continue
    if (!organizations && ORGANIZATION_TABLES.has(model.tableName)) continue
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
    group(meta.group).models.push({
      slug: meta.slug,
      icon: meta.icon,
      label: meta.label,
      labelPlural: meta.labelPlural,
      count: rows,
      ...(unmigrated ? { unmigrated } : {}),
      permissions: toAdminPermissions(access),
      access,
    })
  }

  for (const page of getAdminPages()) {
    if (page.permission && !accessHasPerm(authAccess, page.permission)) continue
    group(page.group).pages.push({ path: page.path, to: `/admin/${page.path}`, label: page.label, icon: page.icon })
  }

  const cards = getDashboardCards()
    .filter(card => !card.permission || accessHasPerm(authAccess, card.permission))
    .map(card => ({
      name: card.name,
      component: card.props ? { name: card.component, props: card.props } : { name: card.component },
      ...(card.title !== undefined ? { title: card.title } : {}),
      size: card.size,
      hasData: typeof card.data === 'function',
    }))

  return { groups: [...groups.values()], cards }
})
