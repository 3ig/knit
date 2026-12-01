/**
 * Static checks of an admin registration against its table (Django: the admin's `E1xx` system
 * checks). TypeScript catches these in typed code; the checks cover untyped edits, generated code
 * and agents, and run in `registerAdminModel()` (a warning) and `pnpm manage check` (an error).
 */
import { getTableColumns } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { AdminModelConfig } from './registry'

const FIELD_LISTS = [
  'listDisplay', 'searchFields', 'readonlyFields', 'exclude', 'listFilter', 'fields', 'listEditable',
  'autocompleteFields', 'rawIdFields',
] as const
const FIELD_KEYS = ['help', 'widgets', 'prepopulatedFields'] as const

const squash = (s: string): string => s.toLowerCase().replace(/_/g, '')

/** Problems with field names in `config`, e.g. `listDisplay: unknown field "in_stock" (did you mean "inStock"?)`. */
export function adminConfigProblems<T extends PgTable>(table: T, config: AdminModelConfig<T>): string[] {
  const known = Object.keys(getTableColumns(table))
  const knownSet = new Set(known)
  const problems: string[] = []
  const unknown = (option: string, field: string): void => {
    const guess = known.find(k => squash(k) === squash(field))
    problems.push(`${option}: unknown field "${field}"${guess ? ` (did you mean "${guess}"?)` : ''}`)
  }
  const checkList = (option: string, fields: readonly unknown[] | undefined): void => {
    for (const field of fields ?? []) {
      if (typeof field === 'string' && !knownSet.has(field)) unknown(option, field)
    }
  }
  const c = config as Record<string, unknown>

  for (const option of FIELD_LISTS) checkList(option, c[option] as readonly unknown[] | undefined)
  for (const option of FIELD_KEYS) checkList(option, Object.keys((c[option] as object | undefined) ?? {}))
  checkList('prepopulatedFields', Object.values(config.prepopulatedFields ?? {}) as string[])
  checkList('ordering', (config.ordering ?? []).map(o => String(o).replace(/^-/, '')))
  for (const option of ['displayField', 'dateHierarchy'] as const) {
    if (config[option] !== undefined) checkList(option, [config[option]])
  }
  for (const [i, fieldset] of (config.fieldsets ?? []).entries()) checkList(`fieldsets[${i}].fields`, fieldset.fields)
  return problems
}
