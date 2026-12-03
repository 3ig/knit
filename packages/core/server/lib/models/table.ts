/** Small Drizzle table helpers shared by the model service and the CLI. */
import { getTableColumns, getTableName, is } from 'drizzle-orm'
import { getTableConfig, PgTable, type PgColumn } from 'drizzle-orm/pg-core'
import { knitError } from '../../../shared/errors'

/** A table's primary key, returned by `primaryKeyOf`. */
export interface PrimaryKey {
  /** JS property name of the column (`id`). */
  key: string
  /** The Drizzle column. */
  column: PgColumn
}

const pkCache = new WeakMap<PgTable, PrimaryKey>()

/** @internal The table's single-column primary key (Knit requires exactly one, like the admin). */
export function primaryKeyOf(table: PgTable): PrimaryKey {
  const cached = pkCache.get(table)
  if (cached) return cached
  const columns = getTableColumns(table) as Record<string, PgColumn>
  const primaries = Object.entries(columns).filter(([, c]) => c.primary)
  if (primaries.length !== 1 || getTableConfig(table).primaryKeys.length) {
    throw knitError('KNIT_E1301', `[knit:models] Table "${getTableName(table)}" needs exactly one single-column primary key, e.g. \`id: serial('id').primaryKey()\`. Composite keys are not supported: add an id column and a unique index instead.`)
  }
  const [key, column] = primaries[0]!
  const pk = { key, column }
  pkCache.set(table, pk)
  return pk
}

/** @internal JS key -> column for every column of the table. */
export function columnsOf(table: PgTable): Record<string, PgColumn> {
  return getTableColumns(table) as Record<string, PgColumn>
}

/**
 * @internal
 * JS key for an SQL column name (`created_at` -> `createdAt`). With `partial`, returns the
 * longest column name contained in `name` (used for constraint names).
 */
export function columnKeyForName(table: PgTable, name: string, options: { partial?: boolean } = {}): string | undefined {
  const entries = Object.entries(columnsOf(table))
  if (!options.partial) return entries.find(([, c]) => c.name === name)?.[0]
  return entries
    .filter(([, c]) => name.includes(c.name))
    .sort(([, a], [, b]) => b.name.length - a.name.length)[0]?.[0]
}

/** @internal Every Drizzle pg table in a (merged) schema module, keyed by export name. */
export function tablesOf(schema: Record<string, unknown>): Record<string, PgTable> {
  return Object.fromEntries(
    Object.entries(schema).filter((entry): entry is [string, PgTable] => is(entry[1], PgTable)),
  )
}

/** @internal `blog_post` -> `post`, `auth_user` -> `user`, `item` -> `item`. */
export function modelNameOf(table: PgTable): string {
  const name = getTableName(table)
  const index = name.indexOf('_')
  return (index > 0 ? name.slice(index + 1) : name).replace(/_/g, ' ')
}

/**
 * @internal
 * Orders tables so that referenced tables come before the tables referencing them
 * (self-references are ignored). Used by `loaddata`, `dumpdata` and `flush`.
 */
export function sortByDependencies(tables: readonly PgTable[]): PgTable[] {
  const byName = new Map(tables.map(t => [getTableName(t), t]))
  const visited = new Set<string>()
  const visiting = new Set<string>()
  const sorted: PgTable[] = []
  const visit = (table: PgTable): void => {
    const name = getTableName(table)
    if (visited.has(name) || visiting.has(name)) return
    visiting.add(name)
    for (const fk of getTableConfig(table).foreignKeys) {
      const target = byName.get(getTableName(fk.reference().foreignTable))
      if (target && target !== table) visit(target)
    }
    visiting.delete(name)
    visited.add(name)
    sorted.push(table)
  }
  for (const table of tables) visit(table)
  return sorted
}
