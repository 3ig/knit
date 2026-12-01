/** What the file templates need to know about a model (a Drizzle table). */
import { getTableColumns, getTableName } from 'drizzle-orm'
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core'

export type ColumnKind = 'string' | 'number' | 'bigint' | 'boolean' | 'date' | 'json' | 'other'

export interface ModelColumn {
  /** Property name on the table, e.g. `createdAt`. */
  key: string
  kind: ColumnKind
  /** Must be given on insert: `NOT NULL` without a default. */
  required: boolean
  primary: boolean
  /** Has a foreign key to another table. */
  reference: boolean
  /** Allowed values of an enum column. */
  enumValues?: readonly string[]
  /** `varchar(n)` length. */
  length?: number
}

export interface ModelInfo {
  /** Name of the table's export in the app's schema, e.g. `shopItem`. */
  exportName: string
  /** SQL table name, e.g. `shop_item`. */
  tableName: string
  /** App label: the table prefix and the permission namespace, e.g. `shop`. */
  label: string
  /** Table name without the app prefix, e.g. `item`. */
  model: string
  columns: ModelColumn[]
}

const KINDS: Record<string, ColumnKind> = {
  string: 'string',
  number: 'number',
  bigint: 'bigint',
  boolean: 'boolean',
  date: 'date',
  json: 'json',
}

/** `('shop_order_line', 'shop')` → `order_line`; tables without the prefix keep their name. */
export function modelNameFor(tableName: string, label: string): string {
  return tableName.startsWith(`${label}_`) && tableName.length > label.length + 1 ? tableName.slice(label.length + 1) : tableName
}

/** Reads the columns the templates care about from a Drizzle table. */
export function modelFromTable(exportName: string, table: PgTable, label: string): ModelInfo {
  const tableName = getTableName(table)
  const referencing = new Set(
    getTableConfig(table).foreignKeys.flatMap(fk => fk.reference().columns.map(column => column.name)),
  )
  const columns = Object.entries(getTableColumns(table)).map(([key, column]): ModelColumn => {
    // `varchar(n)` carries its length; other column types have no such property.
    const length: unknown = 'length' in column ? column.length : undefined
    return {
      key,
      kind: KINDS[column.dataType] ?? 'other',
      required: column.notNull && !column.hasDefault,
      primary: column.primary,
      reference: referencing.has(column.name),
      ...(column.enumValues?.length ? { enumValues: column.enumValues } : {}),
      ...(typeof length === 'number' ? { length } : {}),
    }
  })
  return { exportName, tableName, label, model: modelNameFor(tableName, label), columns }
}

/** The model's single-column primary key, if it has one. */
export function primaryKeyOf(model: ModelInfo): ModelColumn | undefined {
  const keys = model.columns.filter(c => c.primary)
  return keys.length === 1 ? keys[0] : undefined
}

/** The column that names a row for people: `name`, `title`, else the first text column. */
export function displayColumnOf(model: ModelInfo): ModelColumn | undefined {
  const text = model.columns.filter(c => c.kind === 'string' && !c.enumValues && !c.reference && !c.primary)
  return text.find(c => c.key === 'name') ?? text.find(c => c.key === 'title') ?? text[0]
}
