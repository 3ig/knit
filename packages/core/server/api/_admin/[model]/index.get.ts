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
})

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
  const scope = and(await adminScope(event, model.table), ownerColumn ? eq(ownerColumn, actor?.user?.id ?? '') : undefined)
  const where = and(buildAdminWhere(info, query), scope)
  const [totalRow] = await db.select({ value: count() }).from(model.table).where(where)
  // The policy's `view` rule, row by row (counts follow the scope alone).
  const items = await adminViewableRows(event, model.table, (await db
    .select(columns)
    .from(model.table)
    .where(where)
    .orderBy(...buildAdminOrderBy(info, query.sort))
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

  return {
    items,
    total: totalRow?.value ?? 0,
    page: query.page,
    perPage,
    labels,
    dateHierarchy: await adminDateHierarchy(db, model, info, query, scope),
    siteUrls,
    ...await adminRowAccess(event, model.table, meta.primaryKey, items).then(access => (access ? { access } : {})),
  }
})
