/**
 * Changelist querying shared by the list, export and date-hierarchy code: search (`q`),
 * `listFilter` lookups (`f.<field>`, `f.<field>__gte|__lte`) and `dateHierarchy` drill-down
 * (`f.<field>__year|__month|__day`).
 */
import { and, asc, count, desc, eq, gte, ilike, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'
import type { AdminDateHierarchy, AdminDateLevel } from '../../../shared/admin'
import { searchVectorInfo } from '../models/columns'
import type { IntrospectedModel } from './introspect'
import type { AdminDatabase, RegisteredAdminModel } from './registry'

/** Query value that means "is empty" for nullable filters. */
export const ADMIN_NULL_FILTER = '__null'

const LOOKUPS = ['exact', 'gte', 'lte', 'year', 'month', 'day'] as const
type Lookup = (typeof LOOKUPS)[number]

export type AdminListQuery = Record<string, unknown>

interface ParsedFilter {
  field: string
  lookup: Lookup
  value: string
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, c => `\\${c}`)
}

/** Reads `f.*` params, keeping only fields the model allows filtering on. */
export function parseAdminFilters(info: IntrospectedModel, query: AdminListQuery): ParsedFilter[] {
  const allowed = new Set(info.meta.listFilter.map(f => f.field))
  if (info.meta.dateHierarchy) allowed.add(info.meta.dateHierarchy)
  const filters: ParsedFilter[] = []
  for (const [key, raw] of Object.entries(query)) {
    if (!key.startsWith('f.')) continue
    const value = Array.isArray(raw) ? raw[0] : raw
    if (typeof value !== 'string' || value === '') continue
    const [field = '', lookup = 'exact'] = key.slice(2).split('__')
    if (!allowed.has(field) || !(LOOKUPS as readonly string[]).includes(lookup)) continue
    filters.push({ field, lookup: lookup as Lookup, value })
  }
  return filters
}

function coerce(column: PgColumn, value: string): unknown {
  if (column.dataType === 'boolean') return value === 'true'
  if (column.dataType === 'number') {
    const n = Number(value)
    return Number.isFinite(n) ? n : undefined
  }
  return value
}

/** `YYYY-MM-DD` (or an ISO string) → Date at the start of that day (UTC), or undefined. */
function parseDay(value: string): Date | undefined {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value)
  return Number.isNaN(d.getTime()) ? undefined : d
}

/** Date bound in the form the column's driver mapping expects (Date objects or strings). */
function dateParam(column: PgColumn, d: Date): Date | string {
  if (column.dataType === 'date') return d
  return column.columnType === 'PgDateString' ? d.toISOString().slice(0, 10) : d.toISOString()
}

function filterCondition(column: PgColumn, filter: ParsedFilter): SQL | undefined {
  switch (filter.lookup) {
    case 'exact': {
      if (filter.value === ADMIN_NULL_FILTER) return isNull(column)
      const value = coerce(column, filter.value)
      return value === undefined ? undefined : eq(column, value)
    }
    case 'gte': {
      const day = parseDay(filter.value)
      return day ? gte(column, dateParam(column, day)) : undefined
    }
    case 'lte': {
      // Inclusive end date: everything before the start of the following day.
      const day = parseDay(filter.value)
      if (!day) return undefined
      const next = /^\d{4}-\d{2}-\d{2}$/.test(filter.value) ? new Date(day.getTime() + 86_400_000) : day
      return lt(column, dateParam(column, next))
    }
    case 'year':
    case 'month':
    case 'day': {
      const n = Number(filter.value)
      if (!Number.isInteger(n)) return undefined
      return sql`extract(${sql.raw(filter.lookup)} from ${column}) = ${n}`
    }
  }
}

export interface AdminWhereOptions {
  /** Skip one date-hierarchy part (used when computing that level's buckets). */
  skipDatePart?: AdminDateLevel
}

/** The `?q=` search text, trimmed and capped. */
function searchText(query: AdminListQuery): string {
  const rawQ = query['q']
  return typeof rawQ === 'string' ? rawQ.trim().slice(0, 200) : ''
}

/**
 * The model's search vector, when a `?q=` search here may use it: every column the vector indexes
 * must be one of the fields this admin model (or resource) shows. A vector that also indexes a
 * hidden field would tell, match by match, what that field contains; the search then falls back to
 * the `searchFields`.
 */
export function searchableVector(info: IntrospectedModel): IntrospectedModel['fullText'] {
  if (!info.fullText) return undefined
  const indexed = Object.keys(searchVectorInfo(info.fullText.column)?.weights ?? {})
  const shown = new Set(Object.values(info.columns).map(column => column.name))
  return indexed.length > 0 && indexed.every(name => shown.has(name)) ? info.fullText : undefined
}

/** The model's search vector matched against `q` and its rank, when the model has one it may search with. */
function fullTextParts(info: IntrospectedModel, q: string): { match: SQL, rank: SQL } | undefined {
  const fullText = q ? searchableVector(info) : undefined
  if (!fullText) return undefined
  const { column, language } = fullText
  const tsQuery = sql`websearch_to_tsquery(${language}::regconfig, ${q})`
  return { match: sql`${column} @@ ${tsQuery}`, rank: sql`ts_rank_cd(${column}, ${tsQuery})` }
}

/**
 * Combined WHERE for search + filters + date hierarchy. The search matches the model's full-text
 * vector when it has one that indexes only shown fields (whole words, stemmed), or any
 * `searchFields` value containing the text.
 */
export function buildAdminWhere(info: IntrospectedModel, query: AdminListQuery, options: AdminWhereOptions = {}): SQL | undefined {
  const { meta, columns } = info
  const conditions: SQL[] = []

  const q = searchText(query)
  if (q && (meta.searchFields.length || searchableVector(info))) {
    const pattern = `%${escapeLike(q)}%`
    const search = or(
      fullTextParts(info, q)?.match,
      ...meta.searchFields.map(key => ilike(sql`${columns[key]!}::text`, pattern)),
    )
    if (search) conditions.push(search)
  }

  for (const filter of parseAdminFilters(info, query)) {
    if (options.skipDatePart && filter.field === meta.dateHierarchy && filter.lookup === options.skipDatePart) continue
    const column = columns[filter.field]
    if (!column) continue
    const condition = filterCondition(column, filter)
    if (condition) conditions.push(condition)
  }

  return conditions.length ? and(...conditions) : undefined
}

/**
 * ORDER BY terms from `?sort=` or the model's default ordering, with the primary key as a tiebreaker.
 * A full-text search without `?sort=` puts the best matches first.
 */
export function buildAdminOrderBy(info: IntrospectedModel, sort: unknown, query: AdminListQuery = {}): SQL[] {
  const explicit = typeof sort === 'string' && sort
  const rank = explicit ? undefined : fullTextParts(info, searchText(query))?.rank
  return [...(rank ? [desc(rank)] : []), ...orderTerms(info, explicit ? [explicit] : info.meta.ordering)]
}

/** The rank of a full-text `?q=` search, best first (for callers that build their own ORDER BY). @internal */
export function adminSearchRank(info: IntrospectedModel, query: AdminListQuery): SQL | undefined {
  const rank = fullTextParts(info, searchText(query))?.rank
  return rank ? desc(rank) : undefined
}

function orderTerms(info: IntrospectedModel, ordering: readonly string[]): SQL[] {
  const terms = ordering
    .map((term) => {
      const descending = term.startsWith('-')
      const column = info.columns[descending ? term.slice(1) : term]
      return column ? (descending ? desc(column) : asc(column)) : undefined
    })
    .filter((o): o is SQL => Boolean(o))
  return [...terms, asc(info.primaryColumn)]
}

function selectedPart(info: IntrospectedModel, query: AdminListQuery, part: AdminDateLevel): number | undefined {
  const raw = query[`f.${info.meta.dateHierarchy}__${part}`]
  const n = Number(Array.isArray(raw) ? raw[0] : raw)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

/** Buckets for the date-hierarchy bar at the current drill-down level. */
export async function adminDateHierarchy(
  db: AdminDatabase,
  model: RegisteredAdminModel,
  info: IntrospectedModel,
  query: AdminListQuery,
  /** More conditions (the row-level policy's scope), ANDed in. */
  scope?: SQL,
): Promise<AdminDateHierarchy | null> {
  const field = info.meta.dateHierarchy
  const column = field ? info.columns[field] : undefined
  if (!field || !column) return null

  const year = selectedPart(info, query, 'year')
  const month = selectedPart(info, query, 'month')
  const day = selectedPart(info, query, 'day')
  const selected: AdminDateHierarchy['selected'] = {
    ...(year !== undefined ? { year } : {}),
    ...(month !== undefined ? { month } : {}),
    ...(day !== undefined ? { day } : {}),
  }
  const level: AdminDateLevel = !selected.year ? 'year' : !selected.month ? 'month' : 'day'
  const part = sql`extract(${sql.raw(level)} from ${column})::int`
  const rows = await db
    .select({ value: part, count: count() })
    .from(model.table)
    .where(and(isNotNull(column), buildAdminWhere(info, query, { skipDatePart: level }), scope))
    .groupBy(part)
    .orderBy(part)

  return { field, level, selected, buckets: rows.map(r => ({ value: Number(r.value), count: r.count })) }
}
