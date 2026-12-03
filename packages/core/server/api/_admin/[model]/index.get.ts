import { and, count, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AdminListResponse, AdminRow } from '../../../../shared/admin'
import { adminDateHierarchy, buildAdminOrderBy, buildAdminWhere } from '../../../lib/admin/filters'
import { computeAdminColumns } from '../../../lib/admin/registry'

/** How many rows' computed columns are worked out at once (a page has up to 500 rows). */
const COMPUTED_CONCURRENCY = 8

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
  // `count: false`: nothing is counted; one extra row says whether a next page exists.
  const [totalRow] = meta.count ? await db.select({ value: count() }).from(model.table).where(where) : []
  // The policy's `view` rule, row by row (counts follow the scope alone).
  const fetched = (await db
    .select(columns)
    .from(model.table)
    .where(where)
    .orderBy(...buildAdminOrderBy(info, query.sort, query))
    .limit(meta.count ? perPage : perPage + 1)
    .offset((query.page - 1) * perPage)) as AdminRow[]
  const hasMore = fetched.length > perPage
  const items = await adminViewableRows(event, model.table, fetched.slice(0, perPage), { rowKey: meta.primaryKey, column: meta.primaryKey })

  // Display labels for relation columns shown in the list (avoids N+1 in the UI), only for target
  // rows the user may see; other cells show the raw id.
  const labels: AdminListResponse['labels'] = await adminRelationLabels(event, model, info, items, meta.listDisplay)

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
    const logger = useLogger('admin')
    const values = await computeAdminColumns(info.computedColumns, items, context, {
      concurrency: COMPUTED_CONCURRENCY,
      convert: toJsonValue,
      onError: (error, column, item) => logger.withError(error).error(`Computed column "${column.name}" of "${meta.slug}" failed for ${String(item[meta.primaryKey])}`),
    })
    items.forEach((item, index) => {
      computed[String(item[meta.primaryKey])] = values[index] ?? {}
    })
  }

  return {
    items,
    total: meta.count ? totalRow?.value ?? 0 : null,
    ...(meta.count ? {} : { hasMore }),
    page: query.page,
    perPage,
    labels,
    dateHierarchy: await adminDateHierarchy(db, model, info, query, scope),
    siteUrls,
    computed,
    ...await adminRowAccess(event, model.table, meta.primaryKey, items, { deleted }).then(access => (access ? { access } : {})),
  }
})
