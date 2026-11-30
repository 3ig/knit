/**
 * Turns Drizzle table metadata (`getTableConfig`) into admin field/model metadata.
 */
import { getTableColumns, getTableName } from 'drizzle-orm'
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core'
import type { AdminFieldMeta, AdminModelMeta, AdminWidget } from '../../../shared/admin'
import { getAdminModels, type RegisteredAdminModel } from './registry'

export interface IntrospectedModel {
  meta: AdminModelMeta
  /** JS key -> Drizzle column, excluding `exclude`d fields. */
  columns: Record<string, PgColumn>
  primaryColumn: PgColumn
  /** Field keys that may be written (not readonly, not excluded). */
  writableKeys: string[]
}

const NUMBER_TYPES = new Set([
  'PgInteger', 'PgSerial', 'PgSmallInt', 'PgSmallSerial', 'PgBigInt53', 'PgBigSerial53', 'PgReal', 'PgDoublePrecision',
])
const DATETIME_TYPES = new Set(['PgTimestamp', 'PgTimestampString'])
const DATE_TYPES = new Set(['PgDate', 'PgDateString'])
const JSON_TYPES = new Set(['PgJson', 'PgJsonb'])
const LONG_TEXT_KEY = /body|content|description|text|bio|notes|summary|reason/i

function humanize(value: string): string {
  const spaced = value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function inferWidget(key: string, column: PgColumn, isRelation: boolean): AdminWidget {
  if (isRelation) return 'relation'
  const type = column.columnType
  if (column.enumValues?.length) return 'select'
  if (type === 'PgBoolean') return 'boolean'
  if (NUMBER_TYPES.has(type)) return 'number'
  if (DATETIME_TYPES.has(type)) return 'datetime'
  if (DATE_TYPES.has(type)) return 'date'
  if (JSON_TYPES.has(type)) return 'json'
  if (type === 'PgText' && LONG_TEXT_KEY.test(key)) return 'textarea'
  return 'text'
}

function columnLength(column: PgColumn): number | undefined {
  const length = (column as PgColumn & { length?: unknown }).length
  return typeof length === 'number' ? length : undefined
}

function keyForColumn(table: PgTable, column: PgColumn): string | undefined {
  return Object.entries(getTableColumns(table)).find(([, c]) => c.name === column.name)?.[0]
}

function findModelForTable(table: PgTable): RegisteredAdminModel | undefined {
  const name = getTableName(table)
  return getAdminModels().find(m => m.tableName === name)
}

const cache = new WeakMap<RegisteredAdminModel, IntrospectedModel>()

export function introspectModel(model: RegisteredAdminModel): IntrospectedModel {
  const cached = cache.get(model)
  if (cached) return cached

  const { table, config } = model
  const tableConfig = getTableConfig(table)
  const allColumns = getTableColumns(table) as Record<string, PgColumn>

  const primaries = Object.entries(allColumns).filter(([, c]) => c.primary)
  const compositePk = tableConfig.primaryKeys[0]
  if (primaries.length !== 1 || compositePk) {
    throw new Error(`[framework:admin] "${model.slug}" needs exactly one single-column primary key.`)
  }
  const [primaryKey, primaryColumn] = primaries[0]!

  // SQL column name -> relation target
  const relations = new Map<string, { model: string | null, table: string }>()
  for (const fk of tableConfig.foreignKeys) {
    const ref = fk.reference()
    if (ref.columns.length !== 1) continue
    const target = findModelForTable(ref.foreignTable)
    relations.set(ref.columns[0]!.name, { model: target?.slug ?? null, table: getTableName(ref.foreignTable) })
  }

  const exclude = new Set<string>(config.exclude ?? [])
  const readonly = new Set<string>(config.readonlyFields ?? [])
  const widgets = (config.widgets ?? {}) as Partial<Record<string, AdminWidget>>
  const help = (config.help ?? {}) as Partial<Record<string, string>>
  const prepopulated = (config.prepopulatedFields ?? {}) as Partial<Record<string, string>>

  const columns: Record<string, PgColumn> = {}
  const fields: AdminFieldMeta[] = []
  for (const [key, column] of Object.entries(allColumns)) {
    if (exclude.has(key)) continue
    columns[key] = column
    const relation = relations.get(column.name)
    const generated = Boolean((column as PgColumn & { generated?: unknown }).generated)
    const isReadonly = readonly.has(key) || generated || (column.primary && column.hasDefault)
    fields.push({
      key,
      column: column.name,
      label: humanize(key.replace(/Id$/, '') || key),
      widget: widgets[key] ?? inferWidget(key, column, Boolean(relation)),
      required: column.notNull && !column.hasDefault && !isReadonly,
      nullable: !column.notNull,
      readonly: isReadonly,
      primary: column.primary,
      maxLength: columnLength(column),
      enumValues: column.enumValues?.length ? [...column.enumValues] : undefined,
      relation,
      help: help[key],
      prepopulateFrom: prepopulated[key] && prepopulated[key] in allColumns ? prepopulated[key] : undefined,
    })
  }

  const fieldKeys = fields.map(f => f.key)
  const displayField = config.displayField && fieldKeys.includes(config.displayField)
    ? config.displayField
    : (['name', 'title', 'label', 'email', 'slug'].find(k => fieldKeys.includes(k)) ?? primaryKey)

  const listDisplay = (config.listDisplay ?? fieldKeys.filter(k => k !== primaryKey).slice(0, 6))
    .filter(k => fieldKeys.includes(k))

  const meta: AdminModelMeta = {
    slug: model.slug,
    icon: config.icon,
    label: config.label,
    labelPlural: config.labelPlural,
    group: config.group,
    primaryKey,
    displayField,
    perPage: config.perPage,
    ordering: config.ordering ?? [`-${primaryKey}`],
    listDisplay,
    searchFields: (config.searchFields ?? []).filter(k => fieldKeys.includes(k)),
    permissions: {
      create: config.permissions?.create ?? true,
      update: config.permissions?.update ?? true,
      delete: config.permissions?.delete ?? true,
    },
    fields,
  }

  const introspected: IntrospectedModel = {
    meta,
    columns,
    primaryColumn: primaryColumn,
    writableKeys: fields.filter(f => !f.readonly).map(f => f.key),
  }
  cache.set(model, introspected)
  return introspected
}

/** Resolves the JS key of a relation's target column on the referenced table. */
export function relationTargetKey(table: PgTable, fieldKey: string): { table: PgTable, key: string } | undefined {
  const column = (getTableColumns(table) as Record<string, PgColumn>)[fieldKey]
  if (!column) return undefined
  for (const fk of getTableConfig(table).foreignKeys) {
    const ref = fk.reference()
    if (ref.columns.length === 1 && ref.columns[0]!.name === column.name) {
      const key = keyForColumn(ref.foreignTable, ref.foreignColumns[0]!)
      return key ? { table: ref.foreignTable, key } : undefined
    }
  }
  return undefined
}
