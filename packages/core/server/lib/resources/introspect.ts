/**
 * Resource field metadata, reusing the admin's table introspection (widgets, labels, relations)
 * with the resource's own `fields` / `exclude` / `readonlyFields`.
 */
import { getTableColumns } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import type { AdminFieldMeta } from '../../../shared/admin'
import { buildAdminEntry, type AdminModelConfig } from '../admin/registry'
import { searchableVector } from '../admin/filters'
import { introspectModel, type IntrospectedModel } from '../admin/introspect'
import { getModelMeta } from '../models'
import type { ResourceDefinition } from './types'
import { knitError } from '../../../shared/errors'

/** @internal Resolved field lists and paging settings of a resource, used by the resource handlers. */
export interface ResourceInfo {
  /** Admin-style introspection limited to the visible fields (drives search/filter/sort SQL). */
  model: IntrospectedModel
  label: string
  labelPlural: string
  primaryKey: string
  primaryColumn: PgColumn
  /** Visible fields in order. */
  fields: AdminFieldMeta[]
  /** Visible field keys. */
  visibleKeys: string[]
  /** Keys a request body may write. */
  writableKeys: string[]
  searchFields: string[]
  filterFields: string[]
  orderingFields: string[]
  ordering: string[]
  perPage: number
  maxPerPage: number
  pagination: 'page' | 'cursor'
}

const cache = new WeakMap<ResourceDefinition, ResourceInfo>()

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

const UNSORTABLE = new Set(['json', 'file'])

/** @internal Resolves (and caches) a resource's visible fields, labels and paging settings. */
export function resourceInfo(resource: ResourceDefinition): ResourceInfo {
  const cached = cache.get(resource)
  if (cached) return cached

  const { table, options } = resource
  const all = getTableColumns(table) as Record<string, PgColumn>
  const allKeys = Object.keys(all)
  const pk = allKeys.find(k => all[k]!.primary)
  if (!pk) throw knitError('KNIT_E1301', `[knit:resources] "${resource.slug}" needs a single-column primary key.`)

  const listed = options.fields ? new Set<string>([pk, ...options.fields]) : undefined
  const excluded = new Set<string>(options.exclude ?? [])
  excluded.delete(pk)
  const exclude = allKeys.filter(k => excluded.has(k) || (listed !== undefined && !listed.has(k)))

  const modelMeta = getModelMeta(table)
  // The resource's own `searchFields`, else the model's; either way only fields the resource shows.
  const searchFields = (options.searchFields ?? modelMeta.searchFields ?? []) as string[]
  const label = options.label ?? capitalize(modelMeta.verboseName)
  const config: AdminModelConfig<PgTable> = {
    slug: resource.slug,
    label,
    labelPlural: options.labelPlural ?? capitalize(modelMeta.verboseNamePlural),
    fields: (options.fields ? (options.fields.includes(pk as never) ? [...options.fields] : [pk, ...options.fields]) : []) as string[] as NonNullable<AdminModelConfig<PgTable>['fields']>,
    exclude: exclude as NonNullable<AdminModelConfig<PgTable>['exclude']>,
    readonlyFields: (options.readonlyFields ?? []) as string[] as NonNullable<AdminModelConfig<PgTable>['readonlyFields']>,
    searchFields: searchFields as NonNullable<AdminModelConfig<PgTable>['searchFields']>,
    listFilter: (options.filterFields ?? []) as string[] as NonNullable<AdminModelConfig<PgTable>['listFilter']>,
    ...(options.displayField !== undefined ? { displayField: options.displayField as NonNullable<AdminModelConfig<PgTable>['displayField']> } : {}),
    ...(options.widgets !== undefined ? { widgets: options.widgets as NonNullable<AdminModelConfig<PgTable>['widgets']> } : {}),
    ...(options.help !== undefined ? { help: options.help as NonNullable<AdminModelConfig<PgTable>['help']> } : {}),
    perPage: options.perPage ?? modelMeta.perPage ?? 20,
  }
  // The model's search vector answers `?q=` only for resources that offer a search (`searchFields`)
  // and expose every column the vector indexes: matching on a field the resource hides would reveal
  // what it contains. Otherwise `?q=` matches the `searchFields` alone.
  const introspected = introspectModel(buildAdminEntry(table, config))
  const model: IntrospectedModel = introspected.meta.searchFields.length && searchableVector(introspected) ? introspected : { ...introspected, fullText: undefined }

  const labels = (options.labels ?? {}) as Partial<Record<string, string>>
  const fields = model.meta.fields.map(f => (labels[f.key] ? { ...f, label: labels[f.key]! } : f))
  const visibleKeys = fields.map(f => f.key)
  const visible = new Set(visibleKeys)
  const ordering = ((options.ordering ?? modelMeta.ordering ?? [`-${pk}`]) as readonly string[])
    .filter(term => visible.has(term.replace(/^-/, '')))

  const info: ResourceInfo = {
    model,
    label: model.meta.label,
    labelPlural: model.meta.labelPlural,
    primaryKey: pk,
    primaryColumn: model.primaryColumn,
    fields,
    visibleKeys,
    writableKeys: model.writableKeys.filter(k => k !== pk || !all[pk]!.hasDefault),
    searchFields: model.meta.searchFields,
    filterFields: model.meta.listFilter.map(f => f.field),
    orderingFields: options.orderingFields
      ? options.orderingFields.filter(k => visible.has(k))
      : fields.filter(f => !UNSORTABLE.has(f.widget)).map(f => f.key),
    ordering: ordering.length ? ordering : [`-${pk}`],
    perPage: model.meta.perPage,
    maxPerPage: Math.max(1, options.maxPerPage ?? 100),
    pagination: options.pagination ?? 'page',
  }
  cache.set(resource, info)
  return info
}
