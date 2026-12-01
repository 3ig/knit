import { and, asc, isNotNull } from 'drizzle-orm'
import type { AdminChoice } from '../../../../shared/admin'

const LIMIT = 100

/**
 * Distinct values of a `values`-type list filter.
 * `GET /api/_admin/:model/_values?field=<key>`
 */
export default defineEventHandler(async (event): Promise<AdminChoice[]> => {
  const { model, info } = resolveAdminModel(event)
  const field = String(getQuery(event)['field'] ?? '')
  const filter = info.meta.listFilter.find(f => f.field === field && f.type === 'values')
  const column = filter ? info.columns[field] : undefined
  if (!column) throw createError({ statusCode: 400, statusMessage: `"${field}" is not a value filter` })

  const rows = await useAdminDB()
    .selectDistinct({ value: column })
    .from(model.table)
    .where(and(isNotNull(column), await adminScope(event, model.table)))
    .orderBy(asc(column))
    .limit(LIMIT)

  return rows.map(r => ({ value: String(r.value), label: String(r.value) }))
})
