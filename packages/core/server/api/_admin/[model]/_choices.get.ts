import { and, asc, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminChoice } from '../../../../shared/admin'

const querySchema = z.object({
  q: z.string().trim().max(200).optional(),
  ids: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

/** `{ value, label }` options for foreign-key selects pointing at this model. */
export default defineEventHandler(async (event): Promise<AdminChoice[]> => {
  const { model, info } = resolveAdminModel(event)
  const query = await getValidatedQuery(event, querySchema.parse)
  const labelCol = info.columns[info.meta.displayField]!
  const valueCol = info.primaryColumn

  const filters: SQL[] = []
  if (query.q) filters.push(ilike(sql`${labelCol}::text`, `%${query.q.replace(/[\\%_]/g, c => `\\${c}`)}%`))
  if (query.ids) {
    const ids = query.ids.split(',').filter(Boolean).map(id => (valueCol.dataType === 'number' ? Number(id) : id))
    if (ids.length) filters.push(inArray(valueCol, ids))
  }

  const rows = await useDB()
    .select({ value: valueCol, label: labelCol })
    .from(model.table)
    // Only rows of this model the user may see (its row-level policy).
    .where(and(filters.length ? or(...filters) : undefined, await adminScope(event, model.table)))
    .orderBy(asc(labelCol))
    .limit(query.limit)

  const visible = await adminViewableRows(event, model.table, rows as Record<string, unknown>[], { rowKey: 'value', column: info.meta.primaryKey })
  return visible.map(r => ({ value: r['value'] as string | number, label: String(r['label'] ?? r['value']) }))
})
