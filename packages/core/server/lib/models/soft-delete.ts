/**
 * Soft delete (`defineModelMeta(table, { softDelete: 'deletedAt' })`): which rows a read sees.
 * Every read path that does not go through `useModel` (the admin's and the resources' own queries)
 * ANDs `notDeletedWhere(table)` into its filter, as `useModel` does in its `scoped()` reads.
 */
import { isNotNull, isNull, type SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import { getModelMeta } from './registry'
import { columnsOf } from './table'
import { knitError } from '../../../shared/errors'

/** Which rows of a soft-delete model a read sees: live ones (`exclude`), all (`include`) or the trash (`only`). */
export type DeletedMode = 'exclude' | 'include' | 'only'

/** @internal The soft-delete column of `table`, or `undefined` when the model has no `softDelete` option. */
export function softDeleteColumnOf(table: PgTable): { key: string, column: PgColumn } | undefined {
  const key = getModelMeta(table).softDelete as string | undefined
  if (!key) return undefined
  const column = columnsOf(table)[key]
  if (!column) throw knitError('KNIT_E1305', `[knit:models] softDelete of ${getModelMeta(table).verboseName} names "${key}", which is not a column. Fields: ${Object.keys(columnsOf(table)).join(', ')}.`)
  return { key, column }
}

/**
 * The condition that keeps a read to the rows `mode` asks for: `deleted_at IS NULL` (the default),
 * `IS NOT NULL` for the trash, nothing for `include`. `undefined` for a model without soft delete,
 * so it can always be ANDed in.
 * @example
 * const rows = await db.select().from(post).where(and(eq(post.published, true), notDeletedWhere(post)))
 */
export function notDeletedWhere(table: PgTable, mode: DeletedMode = 'exclude'): SQL | undefined {
  if (mode === 'include') return undefined
  const soft = softDeleteColumnOf(table)
  if (!soft) return undefined
  return mode === 'only' ? isNotNull(soft.column) : isNull(soft.column)
}
