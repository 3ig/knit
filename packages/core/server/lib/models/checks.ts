/**
 * Checks of model options that `manage check` reports (and that would otherwise surprise someone
 * only in production): a soft-delete model whose unique constraints still count rows in the trash.
 */
import { getTableName } from 'drizzle-orm'
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core'
import { getModelMeta } from './registry'
import { columnsOf } from './table'

/** @internal One finding about a model's options. */
export interface ModelOptionProblem {
  /** `error` fails `manage check`; `warn` is reported only. */
  level: 'error' | 'warn'
  /** What is wrong, in one line. */
  message: string
  /** How to fix it. */
  hint?: string
  /** The error code whose page explains it. */
  code?: 'KNIT_E1305'
}

/** @internal The problems with `table`'s model options (empty when there are none). */
export function modelOptionProblems(table: PgTable): ModelOptionProblem[] {
  const meta = getModelMeta(table)
  const problems: ModelOptionProblem[] = []
  const soft = meta.softDelete as string | undefined
  if (soft) {
    const config = getTableConfig(table)
    const deleted = columnsOf(table)[soft]?.name ?? soft
    const unique: string[] = []
    for (const column of Object.values(columnsOf(table))) if (column.isUnique) unique.push(column.name)
    for (const constraint of config.uniqueConstraints) unique.push(constraint.columns.map(c => c.name).join(', '))
    for (const index of config.indexes) {
      if (!index.config.unique || index.config.where) continue
      unique.push(index.config.columns.map(c => ('name' in c && typeof c.name === 'string' ? c.name : 'expression')).join(', '))
    }
    for (const columns of unique) {
      problems.push({
        level: 'warn',
        message: `${getTableName(table)} is a soft-delete model, and its unique constraint on (${columns}) also counts rows in the trash`,
        hint: `A deleted row keeps its value, so a new row can't reuse it. Make it a partial unique index: uniqueIndex('${getTableName(table)}_${columns.split(', ')[0]}_live_idx').on(t.${columns.split(', ')[0]}).where(sql\`${deleted} is null\`) (docs/models.md#soft-delete).`,
      })
    }
  }
  return problems
}
