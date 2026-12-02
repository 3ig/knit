import { and, count, eq, inArray } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import type { AdminListResponse, AdminRow } from '../../../../shared/admin'
import { getAdminModel } from '../../../lib/admin'
import { adminDateHierarchy, buildAdminOrderBy, buildAdminWhere } from '../../../lib/admin/filters'
import { introspectModel, relationTargetKey } from '../../../lib/admin/introspect'

const querySchema = z.looseObject({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(500).optional(),
  q: z.string().trim().max(200).optional(),
  sort: z.string().optional(),
  /** `1`: only rows the user owns (the policy's `assignOwner` field). */
  mine: z.enum(['0', '1']).optional(),
  /** `only`: the trash of a soft-delete model. */
  deleted: z.enum(['only']).optional(),
})

/** A computed column's value as JSON (dates as ISO strings, `undefined` as `null`). */
function toJsonValue(value: unknown): unknown {
  if (value === undefined) return null
  if (typeof value === 'bigint') return Number(value)
  return JSON.parse(JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? Number(v) : v)) ?? 'null') as unknown
}

/** Paginated, searchable, sortable, filterable list. */
export default defineEventHandler(async (event): Promise<AdminListResponse> => {
  const { model, info } = resolveAdminModel(event)
  const query = await getValidatedQuery(event, querySchema.parse)
  const { meta, columns } = info
  const perPage = query.perPage ?? meta.perPage
  const db = useAdminDB()

  // The row-level policy's scope (defineModelMeta(table, { policy })), ANDed into every query.
  const ownerColumn = query.mine === '1' && meta.ownerField ? columns[meta.ownerField] : undefined
  const actor = ownerColumn ? await requestActor(event) : undefined
  // Live rows, or the trash with `?deleted=only` (soft-delete models).
  const deleted = query.deleted === 'only' && meta.softDelete ? 'only' : 'exclude'
  const scope = and(await adminScope(event, model.table, { deleted }), ownerColumn ? eq(ownerColumn, actor?.user?.id ?? '') : undefined)
  const where = and(buildAdminWhere(info, query), scope)
  const [totalRow] = await db.select({ value: count() }).from(model.table).where(where)
  // The policy's `view` rule, row by row (counts follow the scope alone).
  const items = await adminViewableRows(event, model.table, (await db
    .select(columns)
    .from(model.table)
    .where(where)
    .orderBy(...buildAdminOrderBy(info, query.sort, query))
    .limit(perPage)
    .offset((query.page - 1) * perPage)) as AdminRow[], { rowKey: meta.primaryKey, column: meta.primaryKey })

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

  const siteUrls: Record<string, string> = {}
  const viewOnSite = model.config.viewOnSite
  if (viewOnSite) {
    for (const item of items) {
      const url = viewOnSite(item)
      if (url) siteUrls[String(item[meta.primaryKey])] = url
    }
  }

  // Computed columns, per row of this page. A failing column logs and shows empty, not a broken list.
  const computed: AdminListResponse['computed'] = {}
  if (info.computedColumns.length && items.length) {
    const context = await adminRequestContext(event)
    await Promise.all(items.map(async (item) => {
      const values: Record<string, unknown> = {}
      for (const column of info.computedColumns) {
        try {
          values[column.name] = toJsonValue(await column.value(item, context))
        }
        catch (error) {
          values[column.name] = null
          useLogger('admin').withError(error).error(`Computed column "${column.name}" of "${meta.slug}" failed for ${String(item[meta.primaryKey])}`)
        }
      }
      computed[String(item[meta.primaryKey])] = values
    }))
  }

  return {
    items,
    total: totalRow?.value ?? 0,
    page: query.page,
    perPage,
    labels,
    dateHierarchy: await adminDateHierarchy(db, model, info, query, scope),
    siteUrls,
    computed,
    ...await adminRowAccess(event, model.table, meta.primaryKey, items).then(access => (access ? { access } : {})),
  }
})
