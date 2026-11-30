import { count } from 'drizzle-orm'
import type { AdminIndexResponse } from '../../../shared/admin'
import { getAdminModels } from '../../lib/admin'
import { introspectModel } from '../../lib/admin/introspect'

/** Registered models grouped by app label, with row counts (Django admin index). */
export default defineEventHandler(async (): Promise<AdminIndexResponse> => {
  const db = useDB()
  const groups = new Map<string, AdminIndexResponse['groups'][number]>()

  for (const model of getAdminModels()) {
    const { meta } = introspectModel(model)
    const [row] = await db.select({ value: count() }).from(model.table)
    const group = groups.get(meta.group) ?? { name: meta.group, models: [] }
    group.models.push({
      slug: meta.slug,
      icon: meta.icon,
      label: meta.label,
      labelPlural: meta.labelPlural,
      count: row?.value ?? 0,
      permissions: meta.permissions,
    })
    groups.set(meta.group, group)
  }

  return { groups: [...groups.values()] }
})
