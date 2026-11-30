import { asc, count, desc, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { AdminListResponse, AdminRow } from '../../../../shared/admin'
import { getAdminModel } from '../../../lib/admin'
import { introspectModel, relationTargetKey } from '../../../lib/admin/introspect'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(500).optional(),
  q: z.string().trim().max(200).optional(),
  sort: z.string().optional(),
})

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, c => `\\${c}`)
}

/** Paginated, searchable, sortable list (Django changelist). */
export default defineEventHandler(async (event): Promise<AdminListResponse> => {
  const { model, info } = resolveAdminModel(event)
  const query = await getValidatedQuery(event, querySchema.parse)
  const { meta, columns } = info
  const perPage = query.perPage ?? meta.perPage
  const db = useDB()

  let where: SQL | undefined
  if (query.q && meta.searchFields.length) {
    const pattern = `%${escapeLike(query.q)}%`
    where = or(...meta.searchFields.map(key => ilike(sql`${columns[key]!}::text`, pattern)))
  }

  const ordering = query.sort ? [query.sort] : meta.ordering
  const orderBy = ordering
    .map((term) => {
      const descending = term.startsWith('-')
      const column = columns[descending ? term.slice(1) : term]
      return column ? (descending ? desc(column) : asc(column)) : undefined
    })
    .filter((o): o is SQL => Boolean(o))

  const [totalRow] = await db.select({ value: count() }).from(model.table).where(where)
  const items = (await db
    .select(columns)
    .from(model.table)
    .where(where)
    .orderBy(...orderBy, asc(info.primaryColumn))
    .limit(perPage)
    .offset((query.page - 1) * perPage)) as AdminRow[]

  // Resolve display labels for relation columns shown in the list (avoids N+1 in the UI).
  const labels: AdminListResponse['labels'] = {}
  for (const field of meta.fields) {
    if (!field.relation?.model || !meta.listDisplay.includes(field.key)) continue
    const target = getAdminModel(field.relation.model)
    const targetKey = relationTargetKey(model.table, field.key)
    if (!target || !targetKey) continue
    const ids = [...new Set(items.map(i => i[field.key]).filter(v => v !== null && v !== undefined))]
    if (!ids.length) continue
    const targetInfo = introspectModel(target)
    const valueCol = targetInfo.columns[targetKey.key] as PgColumn
    const labelCol = targetInfo.columns[targetInfo.meta.displayField] as PgColumn
    const rows = await db
      .select({ value: valueCol, label: labelCol })
      .from(target.table)
      .where(inArray(valueCol, ids))
    labels[field.key] = Object.fromEntries(rows.map(r => [String(r.value), String(r.label)]))
  }

  return { items, total: totalRow?.value ?? 0, page: query.page, perPage, labels }
})
