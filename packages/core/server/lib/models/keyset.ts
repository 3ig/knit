/**
 * Cursor ("keyset") pagination: the next page starts after the last row of this one, found by
 * comparing the ordering columns instead of counting and skipping rows. A request costs the same
 * on page 1 and on page 10,000, and there is no `count(*)`.
 *
 * The cursor holds the last row's ordering values as the database prints them (`column::text`),
 * and they are cast back to the column's type for the comparison. So a timestamp keeps its
 * microseconds and a bigint its digits: a JS `Date` or `number` would lose them, and the same
 * row would come back on the next page.
 */
import { and, asc, desc, getTableColumns, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { ModelError } from './errors'
import type { ModelDatabase } from './types'

/** @internal One ordering column of a cursor-paginated list. */
export interface KeysetTerm {
  /** Field key. */
  key: string
  column: PgColumn
  descending: boolean
}

/**
 * 400: the cursor is malformed, or belongs to a list with another ordering.
 * @experimental
 */
export class InvalidCursorError extends ModelError {
  readonly statusCode = 400
  readonly statusMessage: string

  constructor(reason: string) {
    super(`Invalid cursor: ${reason}`)
    this.name = 'InvalidCursorError'
    this.statusMessage = this.message
  }
}

/**
 * @internal
 * The ordering of a cursor list: the given fields (`'title'`, `'-createdAt'`), then the primary
 * key ascending, which makes every position unique. Fields after the primary key are dropped:
 * they can't change the order.
 */
export function keysetTerms(columns: Record<string, PgColumn>, ordering: readonly string[], pkKey: string): KeysetTerm[] {
  const terms: KeysetTerm[] = []
  for (const item of ordering) {
    const descending = item.startsWith('-')
    const key = descending ? item.slice(1) : item
    if (terms.some(t => t.key === key)) continue
    terms.push({ key, column: columns[key]!, descending })
    if (key === pkKey) return terms
  }
  terms.push({ key: pkKey, column: columns[pkKey]!, descending: false })
  return terms
}

/** @internal `ORDER BY` for the terms. Nulls keep Postgres' default place: last ascending, first descending. */
export function keysetOrderBy(terms: readonly KeysetTerm[]): SQL[] {
  return terms.map(t => (t.descending ? desc(t.column) : asc(t.column)))
}

/** A date or timestamp as Postgres prints it (`2026-03-01 10:00:00.123456+00`); the database checks the values. */
const DATE_TEXT = /^(?:-?infinity|\d{4,}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(?:Z|[+-]\d{2}(?::?\d{2}){0,2})?(?: BC)?)$/

const signature = (terms: readonly KeysetTerm[]): string => terms.map(t => `${t.descending ? '-' : ''}${t.key}`).join(',')

/** @internal The cursor for the row whose ordering values (as text, `null` for NULL) are `values`. */
export function encodeCursor(terms: readonly KeysetTerm[], values: readonly (string | null)[]): string {
  return Buffer.from(JSON.stringify({ o: signature(terms), v: values }), 'utf8').toString('base64url')
}

/** @internal The ordering values in a cursor; throws `InvalidCursorError` unless it fits `terms`. */
export function decodeCursor(terms: readonly KeysetTerm[], cursor: string): (string | null)[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  }
  catch {
    throw new InvalidCursorError('it is not one this API gave out.')
  }
  const { o, v } = (parsed ?? {}) as { o?: unknown, v?: unknown }
  if (typeof o !== 'string' || !Array.isArray(v) || v.length !== terms.length || !v.every(x => x === null || typeof x === 'string')) {
    throw new InvalidCursorError('it is not one this API gave out.')
  }
  if (o !== signature(terms)) throw new InvalidCursorError(`it was made for the ordering "${o}", and this request orders by "${signature(terms)}". Start again without a cursor.`)
  const values = v as (string | null)[]
  values.forEach((value, i) => {
    const { column, key } = terms[i]!
    if (value === null) {
      if (column.notNull) throw new InvalidCursorError(`"${key}" can't be empty.`)
      return
    }
    // The database checks the rest when it casts; these keep the common cases from reaching it.
    if (column.dataType === 'number' && !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) throw new InvalidCursorError(`"${key}" is not a number.`)
    if (column.dataType === 'date' && !DATE_TEXT.test(value)) throw new InvalidCursorError(`"${key}" is not a date.`)
    if (value.length > 2000 || value.includes('\u0000')) throw new InvalidCursorError(`"${key}" is not a value of this list.`)
  })
  return values
}

/** `serial` and friends are column declarations, not types a value can be cast to. */
const CAST_TYPES: Record<string, string> = { serial: 'integer', smallserial: 'smallint', bigserial: 'bigint' }

/** A cursor value as the column's type. */
function typed(column: PgColumn, value: string): SQL {
  const type = column.getSQLType()
  return sql`${value}::${sql.raw(CAST_TYPES[type.toLowerCase()] ?? type)}`
}

/**
 * @internal
 * Rows that come after the cursor position, as SQL. For terms a, b, c with values x, y, z:
 * `a after x OR (a = x AND b after y) OR (a = x AND b = y AND c after z)`, where "after" follows
 * each term's direction and Postgres' default place for nulls.
 */
export function keysetWhere(terms: readonly KeysetTerm[], values: readonly (string | null)[]): SQL {
  const equal = (t: KeysetTerm, v: string | null): SQL => (v === null ? isNull(t.column) : sql`${t.column} = ${typed(t.column, v)}`)
  const after = (t: KeysetTerm, v: string | null): SQL => {
    if (t.descending) {
      // Nulls come first: after a null come all the values, after a value the smaller ones.
      return v === null ? isNotNull(t.column) : sql`${t.column} < ${typed(t.column, v)}`
    }
    // Nulls come last: nothing follows a null; after a value come the larger ones, then the nulls.
    if (v === null) return sql`false`
    const larger = sql`${t.column} > ${typed(t.column, v)}`
    return t.column.notNull ? larger : or(larger, isNull(t.column))!
  }
  const branches = terms.map((term, i) => and(...terms.slice(0, i).map((t, j) => equal(t, values[j]!)), after(term, values[i]!))!)
  return or(...branches)!
}

/** @internal One page of a cursor list. */
export interface KeysetPage<TRow> {
  rows: TRow[]
  /** The cursor for the next page; `null` when this is the last one. */
  next: string | null
}

/**
 * @internal
 * Reads one page: `perPage` rows after `after` (from the start without it) in the terms' order.
 * One query, no count. Asks for one row more than the page to know whether another page follows.
 */
export async function keysetPage<TRow extends Record<string, unknown>>(
  db: ModelDatabase,
  table: PgTable,
  options: { where: SQL | undefined, terms: readonly KeysetTerm[], after?: string | undefined, perPage: number },
): Promise<KeysetPage<TRow>> {
  const { terms, perPage } = options
  const position = options.after ? keysetWhere(terms, decodeCursor(terms, options.after)) : undefined
  const keys = Object.fromEntries(terms.map((t, i) => [`__k${i}`, sql<string | null>`${t.column}::text`]))
  let found: Record<string, unknown>[]
  try {
    found = await db
      .select({ ...getTableColumns(table), ...keys })
      .from(table)
      .where(position && options.where ? and(options.where, position) : (position ?? options.where))
      .orderBy(...keysetOrderBy(terms))
      .limit(perPage + 1) as Record<string, unknown>[]
  }
  catch (error) {
    // Class 22 is "data exception": a cursor value that isn't one of the column's type.
    if (options.after && errorCodes(error).some(code => code.startsWith('22'))) throw new InvalidCursorError('one of its values does not fit this list.')
    throw error
  }
  const page = found.slice(0, perPage)
  const last = page.at(-1)
  const next = found.length > perPage && last
    ? encodeCursor(terms, terms.map((_, i) => last[`__k${i}`] as string | null))
    : null
  const rows = page.map((row) => {
    const out = { ...row }
    terms.forEach((_, i) => delete out[`__k${i}`])
    return out as TRow
  })
  return { rows, next }
}

function errorCodes(error: unknown): string[] {
  const codes: string[] = []
  const seen = new Set<unknown>()
  let current: unknown = error
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string') codes.push(code)
    current = (current as { cause?: unknown }).cause
  }
  return codes
}
