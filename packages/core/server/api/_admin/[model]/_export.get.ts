import type { AdminRow } from '../../../../shared/admin'
import { and } from 'drizzle-orm'
import { buildAdminOrderBy, buildAdminWhere } from '../../../lib/admin/filters'

const EXPORT_LIMIT = 50_000

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const text = value instanceof Date
    ? value.toISOString()
    : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\r\n]/.test(text) || /^[=+\-@\t]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * The current changelist (same `q`, `f.*` and `sort` params as the list) as CSV or JSON.
 * `GET /api/_admin/:model/_export?format=csv|json`. The stored fields only: computed list columns
 * (`listDisplay: [{ name, value }]`) are left out, since computing them for up to 50,000 rows would
 * run their `value` functions that many times.
 */
export default defineEventHandler(async (event) => {
  const { model, info } = resolveAdminModel(event)
  const query = getQuery(event)
  const format = query['format'] === 'json' ? 'json' : 'csv'
  // `?deleted=only`: the trash of a soft-delete model, as the list shows it.
  const deleted = query['deleted'] === 'only' && info.meta.softDelete ? 'only' : 'exclude'

  const rows = await adminViewableRows(event, model.table, (await useAdminDB()
    .select(info.columns)
    .from(model.table)
    .where(and(buildAdminWhere(info, query), await adminScope(event, model.table, { deleted })))
    .orderBy(...buildAdminOrderBy(info, query['sort'], query))
    .limit(EXPORT_LIMIT)) as AdminRow[], { rowKey: info.meta.primaryKey, column: info.meta.primaryKey })

  const stamp = new Date().toISOString().slice(0, 10)
  setResponseHeader(event, 'content-disposition', `attachment; filename="${info.meta.slug}-${stamp}.${format}"`)
  setResponseHeader(event, 'cache-control', 'no-store')

  if (format === 'json') {
    setResponseHeader(event, 'content-type', 'application/json; charset=utf-8')
    return JSON.stringify(rows, null, 2)
  }

  const keys = info.meta.fields.map(f => f.key)
  const lines = [
    info.meta.fields.map(f => csvCell(f.label)).join(','),
    ...rows.map(row => keys.map(k => csvCell(row[k])).join(',')),
  ]
  setResponseHeader(event, 'content-type', 'text/csv; charset=utf-8')
  // BOM so spreadsheet apps detect UTF-8.
  return `\uFEFF${lines.join('\r\n')}\r\n`
})
