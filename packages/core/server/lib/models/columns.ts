/**
 * Column helpers for the model options that need a column of a particular shape: the soft-delete
 * timestamp and the full-text search vector. Kept free of the model service so schema files and
 * drizzle-kit can import them cheaply (they are re-exported from `@knit-framework/core/schema`).
 */
import { getTableName, sql } from 'drizzle-orm'
import { customType, index, timestamp, type PgColumn } from 'drizzle-orm/pg-core'
import { knitError } from '../../../shared/errors'

/** Marks a column built by `searchVector()`; `Symbol.for` keeps it working across module copies. */
export const SEARCH_VECTOR_MARK: unique symbol = Symbol.for('knit.searchVector') as never

/**
 * A search-vector field's weight: `A` counts most, `D` least.
 * @experimental
 */
export type SearchWeight = 'A' | 'B' | 'C' | 'D'

/**
 * Options for `searchVector()`.
 * @experimental
 */
export interface SearchVectorOptions {
  /**
   * The text-search configuration (`english`, `german`, `simple`, …): it decides stemming and stop
   * words. Searches use the same one.
   * @default 'english'
   */
  language?: string
}

/** @internal What `searchVector()` records on its column. */
export interface SearchVectorInfo {
  /** The text-search configuration searches use. */
  language: string
  /** The indexed SQL columns and their weights. */
  weights: Readonly<Record<string, SearchWeight>>
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/i
const WEIGHTS = new Set<string>(['A', 'B', 'C', 'D'])

const tsvector = customType<{ data: string, driverData: string }>({
  dataType: () => 'tsvector',
})

/**
 * A nullable `timestamp with time zone` column for `defineModelMeta(table, { softDelete })`: set
 * when the row is moved to the trash, `null` while it is live.
 * @param name The database column name.
 * @default name 'deleted_at'
 * @example
 * import { softDeleteColumn } from '@knit-framework/core/schema'
 *
 * export const post = pgTable('blog_post', {
 *   id: serial('id').primaryKey(),
 *   title: varchar('title', { length: 200 }).notNull(),
 *   deletedAt: softDeleteColumn(),
 * })
 * defineModelMeta(post, { softDelete: 'deletedAt' })
 */
export function softDeleteColumn(name = 'deleted_at') {
  return timestamp(name, { withTimezone: true })
}

/**
 * A generated `tsvector` column for full-text search, kept up to date by the database from the
 * listed columns: `setweight(to_tsvector(language, coalesce(column, '')), weight)` for each, joined.
 * Pair it with `searchIndex()` and `defineModelMeta(table, { search })`.
 * @param name The database column name.
 * @param weights SQL column names to index, each with its weight (`A` counts most).
 * @param options `language`: the text-search configuration (default `english`).
 * @example
 * import { searchIndex, searchVector } from '@knit-framework/core/schema'
 *
 * export const post = pgTable('blog_post', {
 *   id: serial('id').primaryKey(),
 *   title: varchar('title', { length: 200 }).notNull(),
 *   body: text('body').notNull().default(''),
 *   search: searchVector('search', { title: 'A', body: 'B' }),
 * }, t => [searchIndex(t.search)])
 * defineModelMeta(post, { search: 'search' })
 * @experimental
 */
export function searchVector(name: string, weights: Readonly<Record<string, SearchWeight>>, options: SearchVectorOptions = {}) {
  const language = options.language ?? 'english'
  const entries = Object.entries(weights)
  if (!entries.length) throw knitError('KNIT_E1305', `searchVector('${name}'): list at least one column to index, e.g. { title: 'A', body: 'B' }.`)
  if (!IDENTIFIER.test(language)) throw knitError('KNIT_E1305', `searchVector('${name}'): "${language}" is not a text-search configuration name (english, german, simple, …).`)
  for (const [column, weight] of entries) {
    if (!IDENTIFIER.test(column)) throw knitError('KNIT_E1305', `searchVector('${name}'): "${column}" is not a column name. Use the SQL column names (title, body), not expressions.`)
    if (!WEIGHTS.has(weight)) throw knitError('KNIT_E1305', `searchVector('${name}'): the weight of "${column}" must be 'A', 'B', 'C' or 'D', not "${String(weight)}".`)
  }
  const expression = entries
    .map(([column, weight]) => `setweight(to_tsvector('${language}', coalesce("${column}"::text, '')), '${weight}')`)
    .join(' || ')
  const builder = tsvector(name).generatedAlwaysAs(sql.raw(expression))
  const info: SearchVectorInfo = { language, weights: { ...weights } }
  ;(builder as unknown as { config: Record<symbol, unknown> }).config[SEARCH_VECTOR_MARK] = info
  return builder
}

/**
 * A GIN index on a `searchVector()` column, for the table's extra config, so searches don't read
 * every row. Named `<table>_<column>_idx`.
 * @param column The search-vector column (`t.search`).
 * @example
 * export const post = pgTable('blog_post', { …, search: searchVector('search', { title: 'A' }) }, t => [searchIndex(t.search)])
 * @experimental
 */
export function searchIndex(column: PgColumn) {
  return index(`${getTableName(column.table)}_${column.name}_idx`).using('gin', column)
}

/** @internal The search-vector settings of a column built by `searchVector()`, or `undefined`. */
export function searchVectorInfo(column: PgColumn | undefined): SearchVectorInfo | undefined {
  const config = (column as unknown as { config?: Record<symbol, unknown> } | undefined)?.config
  return config?.[SEARCH_VECTOR_MARK] as SearchVectorInfo | undefined
}
