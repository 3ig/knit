/**
 * Turns Drizzle table metadata (`getTableConfig`) into admin field/model metadata.
 */
import { getTableColumns, getTableName } from 'drizzle-orm'
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core'
import { isFileColumn } from '../../../shared/files'
import type {
  AdminComponentRef,
  AdminComputedColumnMeta,
  AdminCustomWidget,
  AdminFieldMeta,
  AdminFieldsetMeta,
  AdminFilterMeta,
  AdminInlineMeta,
  AdminManyToManyMeta,
  AdminModelMeta,
  AdminPanelMeta,
  AdminWidget,
} from '../../../shared/admin'
import { buildAdminEntry, getAdminModels, type AdminComputedColumn, type RegisteredAdminModel } from './registry'
import { knitError } from '../../../shared/errors'
import { getModelMeta, searchVectorInfo } from '../models'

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
  /** The Drizzle table. */
  table: PgTable
  /** The model's full-text search vector (`defineModelMeta(table, { search })`), used by `?q=`. */
  fullText: { column: PgColumn, language: string } | undefined
  /** JS key -> Drizzle column, excluding `exclude`d fields. */
  columns: Record<string, PgColumn>
  primaryColumn: PgColumn
  /** Field keys that may be written (not readonly, not excluded). */
  writableKeys: string[]
  /** The computed list columns (`listDisplay` objects), with their `value` functions. */
  computedColumns: AdminComputedColumn[]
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

/** An `app/admin/` component reference for the UI; `props` only when given. */
function componentRef(name: string, props?: Record<string, unknown>): AdminComponentRef {
  return props ? { name, props } : { name }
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

  const modelMeta = getModelMeta(table)
  const exclude = new Set<string>(config.exclude ?? [])
  const readonly = new Set<string>(config.readonlyFields ?? [])
  // The search vector is maintained by the database and means nothing to read; the trash stamp is
  // set by deleting and restoring, never typed.
  const searchKey = modelMeta.search as string | undefined
  const searchColumn = searchKey ? allColumns[searchKey] : undefined
  const searchInfo = searchVectorInfo(searchColumn)
  for (const [key, column] of Object.entries(allColumns)) if (searchVectorInfo(column)) exclude.add(key)
  const softDeleteKey = modelMeta.softDelete as string | undefined
  if (softDeleteKey) readonly.add(softDeleteKey)
  const widgets = (config.widgets ?? {}) as Partial<Record<string, AdminWidget | AdminCustomWidget>>
  const help = (config.help ?? {}) as Partial<Record<string, string>>
  const prepopulated = (config.prepopulatedFields ?? {}) as Partial<Record<string, string>>
  const choices = (config.choices ?? {}) as Partial<Record<string, readonly string[]>>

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
    // A custom widget is rendered by its component; `widget` stays the inferred one (filters, value conversion).
    const configured = widgets[key]
    const custom = typeof configured === 'object' && configured !== null && typeof configured.component === 'string' ? configured : undefined
    const builtin = typeof configured === 'string' ? configured : undefined
    // `choices`: the values a text field offers, shown as a select (like an enum column's).
    const offered = Array.isArray(choices[key]) && choices[key].length && !relation ? choices[key].map(String) : undefined
    const enumValues = offered ?? (column.enumValues?.length ? [...column.enumValues] : undefined)
    fields.push({
      key,
      column: column.name,
      label: humanize(key.replace(/Id$/, '') || key),
      widget: builtin ?? (relation && rawId.has(key) ? 'rawId' : offered ? 'select' : inferWidget(key, column, Boolean(relation))),
      component: custom ? componentRef(custom.component, custom.props) : undefined,
      cellComponent: custom && custom.cell !== false ? componentRef(custom.cell ?? custom.component, custom.props) : undefined,
      required: column.notNull && !column.hasDefault && !isReadonly,
      nullable: !column.notNull,
      readonly: isReadonly,
      primary: column.primary,
      maxLength: columnLength(column),
      enumValues,
      relation,
      help: help[key],
      prepopulateFrom: prepopulated[key] && prepopulated[key] in allColumns ? prepopulated[key] : undefined,
    })
  }

  const fieldKeys = fields.map(f => f.key)
  const displayField = config.displayField && fieldKeys.includes(config.displayField)
    ? config.displayField
    : (['name', 'title', 'label', 'email', 'slug'].find(k => fieldKeys.includes(k)) ?? primaryKey)

  // Computed columns: valid ones only (`adminConfigProblems` reports the rest), not shadowing a field.
  const computedColumns = (config.listDisplay ?? [])
    .filter((c): c is AdminComputedColumn => typeof c === 'object' && c !== null && typeof c.value === 'function'
      && /^[A-Za-z_]\w*$/.test(c.name) && !(c.name in allColumns))
    .filter((c, i, all) => all.findIndex(o => o.name === c.name) === i)
  const computedNames = new Set(computedColumns.map(c => c.name))
  const listDisplay = (config.listDisplay ?? fieldKeys.filter(k => k !== primaryKey).slice(0, 6))
    .map(c => (typeof c === 'string' ? c : c.name))
    .filter((k, i, all) => (fieldKeys.includes(k) || computedNames.has(k)) && all.indexOf(k) === i)
  const computedMeta: AdminComputedColumnMeta[] = computedColumns.map(c => ({
    name: c.name,
    label: c.label ?? humanize(c.name),
    component: c.component ? componentRef(c.component) : undefined,
  }))
  const panels: AdminPanelMeta[] = (config.panels ?? [])
    .filter(p => typeof p.component === 'string' && p.component.trim() !== '')
    .map(p => ({ component: componentRef(p.component, p.props), position: p.position === 'below' ? 'below' : 'sidebar', title: p.title }))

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

  // The admin's own `ordering`, else the model's (`defineModelMeta`), without fields the admin hides.
  const ordering = config.ordering
    ?? ((modelMeta.ordering ?? []) as string[]).filter(term => fieldKeys.includes(term.replace(/^-/, '')))

  const meta: AdminModelMeta = {
    slug: model.slug,
    icon: config.icon,
    label: config.label,
    labelPlural: config.labelPlural,
    group: config.group,
    primaryKey,
    displayField,
    perPage: config.perPage,
    count: config.count !== false,
    addPage: config.addPage ?? null,
    ordering: ordering.length ? ordering : [`-${primaryKey}`],
    listDisplay,
    computedColumns: computedMeta,
    panels,
    searchFields: ((config.searchFields ?? modelMeta.searchFields ?? []) as string[]).filter(k => fieldKeys.includes(k)),
    permissions: {
      create: config.permissions?.create ?? true,
      update: config.permissions?.update ?? true,
      delete: config.permissions?.delete ?? true,
    },
    // The model's configured ceiling; `_meta` and the index narrow it to the signed-in user.
    access: {
      view: true,
      add: Boolean(config.addPage) || (config.permissions?.create ?? true),
      change: config.permissions?.update ?? true,
      delete: config.permissions?.delete ?? true,
    },
    fields,
    fieldsets,
    listFilter,
    dateHierarchy,
    softDelete: softDeleteKey ?? null,
    canHardDelete: false,
    fullTextSearch: Boolean(searchInfo),
    ownerField: (() => {
      const owner = modelMeta.policy?.assignOwner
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
    table,
    fullText: searchColumn && searchInfo ? { column: searchColumn, language: searchInfo.language } : undefined,
    columns,
    primaryColumn: primaryColumn,
    writableKeys: fields.filter(f => !f.readonly).map(f => f.key),
    computedColumns,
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
