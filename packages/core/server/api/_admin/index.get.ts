import { count } from 'drizzle-orm'
import type { AdminIndexGroup, AdminIndexResponse } from '../../../shared/admin'
import { accessHasPerm } from '../../../shared/auth'
import { getAdminModels, getAdminPages, getDashboardCards } from '../../lib/admin'
import { introspectModel } from '../../lib/admin/introspect'
import { isMissingTableError } from '../../lib/logger/hints'
import { tableRowCounts, type RowCountDatabase } from '../../lib/row-counts'
import { getTableConfig } from 'drizzle-orm/pg-core'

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

  const visible = []
  for (const model of getAdminModels()) {
    const access = effectiveAdminPermissions(authAccess, model)
    if (!access.view) continue
    // Organizations, members and invitations are served only while organizations are on.
    if (!adminModelEnabled(model)) continue
    visible.push({ model, access, meta: introspectModel(model).meta, scope: await adminScope(event, model.table) })
  }
  // Tables nothing narrows for this user: one query reads Postgres' estimates, a second counts the
  // small ones exactly. A table with 10,000 rows or more shows its estimate.
  const unscoped = await tableRowCounts(db as unknown as RowCountDatabase, visible.filter(v => !v.scope).map(v => v.model.table))

  for (const { model, access, meta, scope } of visible) {
    // A model registered before its migration exists must not take the whole dashboard down.
    let rows: number | null = 0
    let unmigrated = false
    let approximate = false
    const name = getTableConfig(model.table).name
    if (!scope) {
      rows = unscoped.counts.get(name) ?? 0
      approximate = unscoped.approximate.has(name)
      unmigrated = !unscoped.counts.has(name)
    }
    else if (!meta.count) {
      // `count: false` with a row-level scope: no estimate fits, and counting is what the option refuses.
      rows = null
    }
    else {
      try {
        // Counted within the user's row-level scope, like the list.
        const [row] = await db.select({ value: count() }).from(model.table).where(scope)
        rows = row?.value ?? 0
      }
      catch (error) {
        if (!isMissingTableError(error)) throw error
        unmigrated = true
      }
    }
    if (unmigrated) useLogger('admin').warn(`Admin model "${meta.slug}" has no table yet. Run \`pnpm manage makemigrations\` and \`pnpm manage migrate\`.`)
    group(meta.group).models.push({
      slug: meta.slug,
      icon: meta.icon,
      label: meta.label,
      labelPlural: meta.labelPlural,
      count: rows,
      ...(approximate ? { approximate } : {}),
      ...(unmigrated ? { unmigrated } : {}),
      permissions: toAdminPermissions(access),
      addPage: meta.addPage,
      access,
    })
  }

  const deniedPages: string[] = []
  for (const page of getAdminPages()) {
    if (page.permission && !accessHasPerm(authAccess, page.permission)) {
      deniedPages.push(page.path)
      continue
    }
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

  return { groups: [...groups.values()], cards, ...(deniedPages.length ? { deniedPages } : {}) }
})
