/**
 * Turns Drizzle table metadata (`getTableConfig`) into admin field/model metadata.
 */
import { getTableColumns, getTableName } from 'drizzle-orm'
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core'
import { isFileColumn } from '../../../shared/files'
import type {
  AdminFieldMeta,
  AdminFieldsetMeta,
  AdminFilterMeta,
  AdminInlineMeta,
  AdminManyToManyMeta,
  AdminModelMeta,
  AdminWidget,
} from '../../../shared/admin'
import { buildAdminEntry, getAdminModels, type RegisteredAdminModel } from './registry'
import { knitError } from '../../../shared/errors'
import { getModelMeta } from '../models'

export interface InlineRuntime {
  meta: AdminInlineMeta
  table: PgTable
  info: IntrospectedModel
  fkColumn: PgColumn
}

export interface ManyToManyRuntime {
  meta: AdminManyToManyMeta
  through: PgTable
  sourceColumn: PgColumn
  targetColumn: PgColumn
  sourceKey: string
  targetKey: string
  target: RegisteredAdminModel
}

export interface IntrospectedModel {
  meta: AdminModelMeta
  /** JS key -> Drizzle column, excluding `exclude`d fields. */
  columns: Record<string, PgColumn>
  primaryColumn: PgColumn
  /** Field keys that may be written (not readonly, not excluded). */
  writableKeys: string[]
  /** Resolved lazily: inline and many-to-many tables may be registered after this model. */
  related: () => { inlines: InlineRuntime[], manyToMany: ManyToManyRuntime[] }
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
  if (isFileColumn(column)) return 'file'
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

export function findModelForTable(table: PgTable): RegisteredAdminModel | undefined {
  const name = getTableName(table)
  return getAdminModels().find(m => m.tableName === name)
}

const EDITABLE_WIDGETS = new Set<AdminWidget>(['boolean', 'text', 'number', 'select'])

function confirmText(confirm: boolean | string | undefined, fallback: string): string | undefined {
  if (!confirm) return undefined
  return typeof confirm === 'string' ? confirm : fallback
}

function filterMeta(field: AdminFieldMeta): AdminFilterMeta | undefined {
  const base = { field: field.key, label: field.label, nullable: field.nullable }
  switch (field.widget) {
    case 'boolean':
      return { ...base, type: 'boolean', options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] }
    case 'select':
      return { ...base, type: 'choices', options: (field.enumValues ?? []).map(v => ({ value: v, label: v })) }
    case 'relation':
    case 'rawId':
      return field.relation?.model ? { ...base, type: 'relation', relationModel: field.relation.model } : { ...base, type: 'values' }
    case 'datetime':
    case 'date':
      return { ...base, type: 'date' }
    case 'json':
      return undefined
    default:
      return field.enumValues?.length
        ? { ...base, type: 'choices', options: field.enumValues.map(v => ({ value: v, label: v })) }
        : { ...base, type: 'values' }
  }
}

function columnKey(table: PgTable, key: string, what: string): PgColumn {
  const column = (getTableColumns(table) as Record<string, PgColumn>)[key]
  if (!column) throw knitError('KNIT_E1401', `[knit:admin] ${what}: "${getTableName(table)}" has no column "${key}".`)
  return column
}

/** Introspects a registered model or, for unregistered tables (e.g. inline children), a default entry. */
const syntheticEntries = new WeakMap<PgTable, RegisteredAdminModel>()
export function introspectTable(table: PgTable): IntrospectedModel {
  const registered = findModelForTable(table)
  if (registered) return introspectModel(registered)
  let entry = syntheticEntries.get(table)
  if (!entry) {
    entry = buildAdminEntry(table)
    syntheticEntries.set(table, entry)
  }
  return introspectModel(entry)
}

function resolveRelated(model: RegisteredAdminModel): ReturnType<IntrospectedModel['related']> {
  const where = `"${model.slug}"`
  const inlines: InlineRuntime[] = (model.config.inlines ?? []).map((inline) => {
    const info = introspectTable(inline.table)
    const fkColumn = columnKey(inline.table, inline.fkField, `inline on ${where}`)
    const childModel = findModelForTable(inline.table)
    const skip = new Set([inline.fkField, info.meta.primaryKey])
    const keys = inline.fields?.length
      ? inline.fields.filter(k => !skip.has(k))
      : info.meta.fields.filter(f => !f.readonly && !skip.has(f.key)).map(f => f.key)
    const fields = keys
      .map(k => info.meta.fields.find(f => f.key === k))
      .filter((f): f is AdminFieldMeta => Boolean(f))
    return {
      table: inline.table,
      info,
      fkColumn,
      meta: {
        name: inline.name ?? getTableName(inline.table),
        label: inline.label ?? info.meta.labelPlural,
        model: childModel?.slug ?? null,
        primaryKey: info.meta.primaryKey,
        fkField: inline.fkField,
        fields,
        extra: Math.max(0, inline.extra ?? 1),
        displayField: info.meta.displayField,
      },
    }
  })

  const manyToMany: ManyToManyRuntime[] = (model.config.manyToMany ?? []).map((m2m) => {
    const target = findModelForTable(m2m.target)
    if (!target) {
      throw knitError('KNIT_E1402', `[knit:admin] manyToMany on ${where}: "${getTableName(m2m.target)}" must be registered with registerAdminModel().`)
    }
    const targetInfo = introspectModel(target)
    return {
      through: m2m.through,
      sourceColumn: columnKey(m2m.through, m2m.sourceField, `manyToMany on ${where}`),
      targetColumn: columnKey(m2m.through, m2m.targetField, `manyToMany on ${where}`),
      sourceKey: m2m.sourceField,
      targetKey: m2m.targetField,
      target,
      meta: {
        name: m2m.name ?? getTableName(m2m.through),
        label: m2m.label ?? targetInfo.meta.labelPlural,
        target: target.slug,
        help: m2m.help,
      },
    }
  })

  return { inlines, manyToMany }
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
    throw knitError('KNIT_E1301', `[knit:admin] "${model.slug}" needs exactly one single-column primary key.`)
  }
  const [primaryKey, primaryColumn] = primaries[0]!

  // SQL column name -> relation target
  const relations = new Map<string, { model: string | null, table: string, numeric: boolean }>()
  for (const fk of tableConfig.foreignKeys) {
    const ref = fk.reference()
    if (ref.columns.length !== 1) continue
    const target = findModelForTable(ref.foreignTable)
    relations.set(ref.columns[0]!.name, {
      model: target?.slug ?? null,
      table: getTableName(ref.foreignTable),
      numeric: ref.columns[0]!.dataType === 'number',
    })
  }

  const exclude = new Set<string>(config.exclude ?? [])
  const readonly = new Set<string>(config.readonlyFields ?? [])
  const widgets = (config.widgets ?? {}) as Partial<Record<string, AdminWidget>>
  const help = (config.help ?? {}) as Partial<Record<string, string>>
  const prepopulated = (config.prepopulatedFields ?? {}) as Partial<Record<string, string>>

  const rawId = new Set<string>(config.rawIdFields ?? [])
  // `fields`: listed fields first, in that order, then the rest in table order.
  const order = (config.fields ?? []).filter(k => k in allColumns)
  const orderedEntries = [
    ...order.map(k => [k, allColumns[k]!] as const),
    ...Object.entries(allColumns).filter(([k]) => !order.includes(k)),
  ]

  const columns: Record<string, PgColumn> = {}
  const fields: AdminFieldMeta[] = []
  for (const [key, column] of orderedEntries) {
    if (exclude.has(key)) continue
    columns[key] = column
    const relation = relations.get(column.name)
    const generated = Boolean((column as PgColumn & { generated?: unknown }).generated)
    const isReadonly = readonly.has(key) || generated || (column.primary && column.hasDefault)
    fields.push({
      key,
      column: column.name,
      label: humanize(key.replace(/Id$/, '') || key),
      widget: widgets[key] ?? (relation && rawId.has(key) ? 'rawId' : inferWidget(key, column, Boolean(relation))),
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

  const fieldByKey = new Map(fields.map(f => [f.key, f]))

  const fieldsets: AdminFieldsetMeta[] = config.fieldsets?.length
    ? config.fieldsets.map(set => ({
        title: set.title,
        description: set.description,
        fields: set.fields.filter(k => fieldByKey.has(k)),
        collapsible: Boolean(set.collapsible || set.collapsed),
        collapsed: Boolean(set.collapsed),
      }))
    : [{ title: '', fields: fieldKeys, collapsible: false, collapsed: false }]

  const listFilter = (config.listFilter ?? [])
    .map(key => fieldByKey.get(key))
    .filter((f): f is AdminFieldMeta => Boolean(f))
    .map(filterMeta)
    .filter((f): f is AdminFilterMeta => Boolean(f))

  const dateHierarchy = config.dateHierarchy && ['datetime', 'date'].includes(fieldByKey.get(config.dateHierarchy)?.widget ?? '')
    ? config.dateHierarchy
    : null

  const listEditable = (config.listEditable ?? []).filter((k) => {
    const f = fieldByKey.get(k)
    return f && !f.readonly && !f.primary && EDITABLE_WIDGETS.has(f.widget)
  })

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
    // The model's configured ceiling; `_meta` and the index narrow it to the signed-in user.
    access: {
      view: true,
      add: config.permissions?.create ?? true,
      change: config.permissions?.update ?? true,
      delete: config.permissions?.delete ?? true,
    },
    fields,
    fieldsets,
    listFilter,
    dateHierarchy,
    ownerField: (() => {
      const owner = getModelMeta(table).policy?.assignOwner
      return owner && fieldByKey.has(owner) ? owner : null
    })(),
    listEditable,
    actions: (config.actions ?? []).map(a => ({
      name: a.name,
      label: a.label,
      icon: a.icon,
      color: a.color ?? 'neutral',
      confirm: confirmText(a.confirm, `Run “${a.label}” on the selected ${config.labelPlural.toLowerCase()}?`),
    })),
    objectActions: (config.objectActions ?? []).map(a => ({
      name: a.name,
      label: a.label,
      icon: a.icon,
      color: a.color ?? 'neutral',
      confirm: confirmText(a.confirm, `Run “${a.label}” on this ${config.label.toLowerCase()}?`),
      inputs: a.inputs ?? [],
    })),
    inlines: [],
    manyToMany: [],
    viewOnSite: typeof config.viewOnSite === 'function',
  }

  let related: ReturnType<IntrospectedModel['related']> | undefined
  const introspected: IntrospectedModel = {
    meta,
    columns,
    primaryColumn: primaryColumn,
    writableKeys: fields.filter(f => !f.readonly).map(f => f.key),
    related: () => (related ??= resolveRelated(model)),
  }
  // Inline/M2M metadata needs other models; resolve it on first use (all admin.ts files are loaded by then).
  Object.defineProperty(meta, 'inlines', { enumerable: true, get: () => introspected.related().inlines.map(i => i.meta) })
  Object.defineProperty(meta, 'manyToMany', { enumerable: true, get: () => introspected.related().manyToMany.map(m => m.meta) })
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
