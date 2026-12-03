/**
 * JSON fixtures (`[{ model, pk, fields }]`) shared by `dumpdata` and `loaddata`.
 * `model` is the SQL table name (e.g. `blog_post`); `fields` are keyed by Drizzle property name.
 */
import { pathToFileURL } from 'node:url'
import { getTableName, sql } from 'drizzle-orm'
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core'
import { primaryKeyOf, sortByDependencies, tablesOf } from '@knit-framework/core/models'
import type { LoadedProject } from './project'
import { knitError } from '@knit-framework/core/errors'

export interface FixtureRecord {
  model: string
  pk: unknown
  fields: Record<string, unknown>
}

/** `"public"."blog_post"`, quoted for raw SQL. */
export function qualifiedName(table: PgTable): string {
  const { name, schema } = getTableConfig(table)
  const quote = (id: string): string => `"${id.replace(/"/g, '""')}"`
  return schema ? `${quote(schema)}.${quote(name)}` : quote(name)
}

/** JSON-safe value: Dates as ISO strings, bigints as strings. */
export function serializeValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'bigint') return value.toString()
  return value
}

/** Reverses `serializeValue` using the column's type. */
export function deserializeValue(column: PgColumn, value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (column.dataType === 'date' && typeof value === 'string') return new Date(value)
  if (column.dataType === 'bigint' && (typeof value === 'string' || typeof value === 'number')) return BigInt(value)
  return value
}

/**
 * Resolves CLI selectors to tables, in dependency order. A selector is a layer name
 * (`example-blog`: all its tables), an SQL table name (`blog_post`) or an export name (`post`).
 * No selectors means every table.
 */
export async function selectTables(
  project: LoadedProject,
  schema: Record<string, unknown>,
  selectors: readonly string[],
): Promise<PgTable[]> {
  const all = tablesOf(schema)
  if (!selectors.length) return sortByDependencies(Object.values(all))

  const picked = new Set<PgTable>()
  for (const selector of selectors) {
    const layer = project.schemas.find(s => s.layer === selector)
    if (layer) {
      const module = await import(pathToFileURL(layer.schemaPath).href) as Record<string, unknown>
      for (const table of Object.values(tablesOf(module))) picked.add(table)
      continue
    }
    const table = all[selector] ?? Object.values(all).find(t => getTableName(t) === selector)
    if (!table) {
      const known = Object.values(all).map(t => getTableName(t)).join(', ')
      throw knitError('KNIT_E2005', `Unknown table or layer "${selector}". Tables: ${known}. Layers: ${project.schemas.map(s => s.layer).join(', ')}.`)
    }
    picked.add(table)
  }
  return sortByDependencies([...picked])
}

/** Resets serial/identity sequences after explicit primary keys were inserted. */
export function sequenceResetSql(table: PgTable): ReturnType<typeof sql.raw> | undefined {
  const { column } = primaryKeyOf(table)
  if (column.dataType !== 'number' && column.dataType !== 'bigint') return undefined
  const name = qualifiedName(table)
  const col = `"${column.name.replace(/"/g, '""')}"`
  const literal = (value: string): string => `'${value.replace(/'/g, '\'\'')}'`
  // setval() is strict: for a non-serial column pg_get_serial_sequence() is NULL and nothing happens.
  return sql.raw(
    `select setval(pg_get_serial_sequence(${literal(name)}, ${literal(column.name)}), `
    + `coalesce(max(${col}), 1), max(${col}) is not null) from ${name}`,
  )
}
