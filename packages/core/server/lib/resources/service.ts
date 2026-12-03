/**
 * The resource operations behind the generated endpoints.
 * Framework-agnostic: every function takes a `ResourceContext` (request, user, database), so the
 * Nitro handler stays thin and the logic is unit-tested against a real database.
 */
import { and, asc, desc, eq, getTableColumns, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import {
  RESOURCE_RESERVED_PARAMS,
  resourceUrl,
  type ResourceChoice,
  type ResourceCursorPage,
  type ResourceFieldMeta,
  type ResourcePage,
  type ResourceSchema,
} from '../../../shared/resources'
import { adminSearchRank, buildAdminWhere } from '../admin/filters'
import { relationTargetKey } from '../admin/introspect'
import { buildScopeWhere, columnsOf, filterViewRule, getModelMeta, keysetPage, keysetTerms, notDeletedWhere, policyApplies, policyContext, useModel, type ModelActor, type ModelService, type Row, type WhereInput } from '../models'
import { resourceInfo, type ResourceInfo } from './introspect'
import { authorize, describePermissions, ResourcePermissionError, ResourceRequestError, ruleFor, ruleIsDynamic } from './permissions'
import { findResourceForTable } from './registry'
import type { ResourceContext, ResourceDefinition, SerializedRow } from './types'

/** Raw query parameters (`getQuery(event)`). */
export type ResourceQuery = Record<string, unknown>

type AnyRow = Record<string, unknown>

const RESERVED = new Set<string>(RESOURCE_RESERVED_PARAMS)

function first(value: unknown): string | undefined {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined
}

function positiveInt(raw: string | undefined, name: string): number | undefined {
  if (raw === undefined || raw === '') return undefined
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1) throw new ResourceRequestError(400, `"${name}" must be a positive integer.`)
  return n
}

/**
 * @internal
 * The rows a resource reads, as SQL: its own `scope(ctx)`, the model policy's scope and, for a
 * soft-delete model, only rows that are not in the trash (resources never show the trash).
 */
export async function resolveScope(ctx: ResourceContext): Promise<SQL | undefined> {
  const trash = notDeletedWhere(ctx.resource.table)
  const scope = ctx.resource.options.scope
  // A scope (the resource's or the model policy's) treats an `undefined` value as "no rows", not "no filter".
  const own = scope ? buildScopeWhere(ctx.resource.table, await scope(ctx)) : undefined
  // The model's row-level policy narrows every resource on the table: a resource can narrow
  // further (its own `scope`), never widen.
  const policy = getModelMeta(ctx.resource.table).policy
  const actor = resourceActor(ctx)
  const model = policyApplies(policy, actor) && policy.scope
    ? buildScopeWhere(ctx.resource.table as PgTable, await policy.scope(policyContext(actor)) as WhereInput<PgTable> | undefined)
    : undefined
  return and(trash, own, model)
}

/** The request's user as a model actor, for the model's row-level policy. */
function resourceActor(ctx: ResourceContext): ModelActor {
  return { user: ctx.user as ModelActor['user'], access: ctx.access, organization: ctx.organization ?? null }
}

/** The model service acting as the request's user: the model's policy checks every write. */
function objectsFor(ctx: ResourceContext): ModelService<PgTable> {
  return useModel(ctx.resource.table as PgTable, { db: ctx.db, actor: resourceActor(ctx) })
}

/** @internal `?q=` search plus `?<field>[__lookup]=` filters (only `filterFields`). */
export function resourceFilterWhere(info: ResourceInfo, query: ResourceQuery): SQL | undefined {
  const mapped: Record<string, unknown> = { q: query['q'] }
  for (const [key, value] of Object.entries(query)) {
    if (!RESERVED.has(key)) mapped[`f.${key}`] = value
  }
  return buildAdminWhere(info.model, mapped)
}

/**
 * @internal
 * `?sort=-createdAt,title` limited to `orderingFields`, else the default ordering; the primary key
 * breaks ties. A full-text `?q=` search without `?sort=` puts the best matches first.
 */
export function resourceOrderBy(info: ResourceInfo, sort: string | undefined, query: ResourceQuery = {}): SQL[] {
  const allowed = new Set(info.orderingFields)
  const requested = (sort ?? '').split(',').map(s => s.trim()).filter(Boolean)
  for (const term of requested) {
    if (!allowed.has(term.replace(/^-/, ''))) {
      throw new ResourceRequestError(400, `Cannot sort by "${term.replace(/^-/, '')}". Allowed: ${info.orderingFields.join(', ') || '(none)'}.`)
    }
  }
  const terms = requested.length ? requested : info.ordering
  const rank = requested.length ? undefined : adminSearchRank(info.model, { q: first(query['q']) })
  const columns = info.model.columns
  const order = terms.map((term) => {
    const descending = term.startsWith('-')
    const column = columns[descending ? term.slice(1) : term]!
    return descending ? desc(column) : asc(column)
  })
  return [...(rank ? [rank] : []), ...order, asc(info.primaryColumn)]
}

/** @internal Parses a path id into the primary key's type; malformed ids are 404s. */
export function parseResourceId(info: ResourceInfo, raw: string): string | number {
  if (info.primaryColumn.dataType === 'number') {
    const id = Number(raw)
    if (!Number.isInteger(id)) throw new ResourceRequestError(404, `${info.label} not found`)
    return id
  }
  if (!raw) throw new ResourceRequestError(404, `${info.label} not found`)
  return raw
}

function pickVisible(info: ResourceInfo, row: AnyRow): SerializedRow {
  return Object.fromEntries(info.visibleKeys.map(k => [k, row[k]]))
}

/** @internal Serializes rows: `prefetch` once, then `serialize` (or the visible fields) per row. */
export async function serializeRows(ctx: ResourceContext, rows: Row<PgTable>[]): Promise<SerializedRow[]> {
  const info = resourceInfo(ctx.resource)
  const { prefetch, serialize } = ctx.resource.options
  const prefetched = prefetch ? await prefetch(rows, ctx) : undefined
  return Promise.all(rows.map(row => (serialize
    ? serialize(row, ctx, prefetched)
    : pickVisible(info, row as AnyRow))))
}

async function serializeOne(ctx: ResourceContext, row: Row<PgTable>): Promise<SerializedRow> {
  const [out] = await serializeRows(ctx, [row])
  return out!
}

function labelOf(ctx: ResourceContext<PgTable>): string {
  const info = resourceInfo(ctx.resource)
  return ctx.action === 'list' || ctx.action === 'create' ? info.labelPlural.toLowerCase() : `this ${info.label.toLowerCase()}`
}

/**
 * @internal
 * The fields a cursor list is ordered by: `?sort=` limited to `orderingFields`, else the default
 * ordering. (`resourceOrderBy` is the same for numbered pages, where a search may rank first.)
 */
function resourceCursorOrdering(info: ResourceInfo, sort: string | undefined): string[] {
  const allowed = new Set(info.orderingFields)
  const requested = (sort ?? '').split(',').map(s => s.trim()).filter(Boolean)
  for (const term of requested) {
    if (!allowed.has(term.replace(/^-/, ''))) {
      throw new ResourceRequestError(400, `Cannot sort by "${term.replace(/^-/, '')}". Allowed: ${info.orderingFields.join(', ') || '(none)'}.`)
    }
  }
  return requested.length ? requested : info.ordering
}

/**
 * `GET <prefix>/<slug>`: numbered pages with a total, or, for a request with `?cursor=` (and
 * always for a `pagination: 'cursor'` resource), a cursor page: no count, `next` for the page after.
 */
export async function listResource(ctx: ResourceContext, query: ResourceQuery): Promise<ResourcePage<SerializedRow> | ResourceCursorPage<SerializedRow>> {
  const info = resourceInfo(ctx.resource)
  await authorize(ctx, labelOf(ctx))
  const perPage = Math.min(positiveInt(first(query['perPage']), 'perPage') ?? info.perPage, info.maxPerPage)
  const where = and(await resolveScope(ctx), resourceFilterWhere(info, query))
  const table: PgTable = ctx.resource.table
  // The model policy's `view` rule, row by row (a total follows the scopes alone).
  const objects = useModel(table, { db: ctx.db, actor: resourceActor(ctx) })
  const viewable = async (rows: Row<PgTable>[]): Promise<Row<PgTable>[]> => {
    const out: Row<PgTable>[] = []
    for (const row of rows) if (await objects.can('view', row)) out.push(row)
    return out
  }

  const cursor = first(query['cursor'])
  if (cursor !== undefined || info.pagination === 'cursor') {
    if (first(query['page']) !== undefined) {
      throw new ResourceRequestError(400, info.pagination === 'cursor'
        ? `${info.labelPlural} are paged by cursor: send \`cursor\` (the \`next\` of the page before), not \`page\`.`
        : 'Send `page` or `cursor`, not both.')
    }
    const terms = keysetTerms(columnsOf(table), resourceCursorOrdering(info, first(query['sort'])), info.primaryKey)
    const { rows, next } = await keysetPage<Row<PgTable>>(ctx.db, table, { where, terms, after: cursor || undefined, perPage })
    return { items: await serializeRows(ctx, await viewable(rows)), next, perPage }
  }

  const page = positiveInt(first(query['page']), 'page') ?? 1
  const [total, rows] = await Promise.all([
    ctx.db.$count(table, where),
    ctx.db.select().from(table).where(where)
      .orderBy(...resourceOrderBy(info, first(query['sort']), query))
      .limit(perPage)
      .offset((page - 1) * perPage),
  ])
  const count = Number(total)
  return {
    items: await serializeRows(ctx, await viewable(rows as Row<PgTable>[])),
    total: count,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(count / perPage)),
  }
}

/** Loads one row inside the scope, or throws 404. */
async function loadRow(ctx: ResourceContext, id: string | number): Promise<Row<PgTable>> {
  const info = resourceInfo(ctx.resource)
  const table: PgTable = ctx.resource.table
  const [row] = await ctx.db.select().from(table)
    .where(and(eq(info.primaryColumn, id), await resolveScope(ctx)))
    .limit(1)
  if (!row || !(await objectsFor(ctx).can('view', row as Row<PgTable>))) throw new ResourceRequestError(404, `${info.label} not found`)
  return row as Row<PgTable>
}

/**
 * Permission + scope for one row.
 * Static rules are decided before the lookup (401/403 before 404); row-level rules after it.
 */
async function authorizeRow(ctx: ResourceContext, rawId: string): Promise<ResourceContext> {
  const info = resourceInfo(ctx.resource)
  const rule = ruleFor(ctx, ctx.action)
  const label = labelOf(ctx)
  if (!ruleIsDynamic(rule)) await authorize(ctx, label)
  const row = await loadRow(ctx, parseResourceId(info, rawId))
  const rowCtx: ResourceContext = { ...ctx, row }
  if (ruleIsDynamic(rule)) await authorize(rowCtx, label)
  return rowCtx
}

/** `GET <prefix>/<slug>/<id>` */
export async function retrieveResource(ctx: ResourceContext, rawId: string): Promise<SerializedRow> {
  const rowCtx = await authorizeRow(ctx, rawId)
  return serializeOne(rowCtx, rowCtx.row!)
}

function pickWritable(info: ResourceInfo, body: unknown): AnyRow {
  if (body === null || body === undefined) return {}
  if (typeof body !== 'object' || Array.isArray(body)) throw new ResourceRequestError(400, 'The request body must be a JSON object.')
  const source = body as AnyRow
  return Object.fromEntries(info.writableKeys.filter(k => k in source).map(k => [k, source[k]]))
}

/** The fields `useModel` may write: the writable ones plus whatever the hook added. */
function writeFields(info: ResourceInfo, data: object): string[] {
  return [...new Set([...info.writableKeys, ...Object.keys(data)])]
}

/** `POST <prefix>/<slug>`: validated by `useModel` (validators, `clean()`, signals). */
export async function createResource(ctx: ResourceContext, body: unknown): Promise<SerializedRow> {
  const info = resourceInfo(ctx.resource)
  await authorize(ctx, labelOf(ctx))
  const picked = pickWritable(info, body)
  const hook = ctx.resource.options.beforeCreate
  const data: object = (hook ? await hook(picked, ctx) : undefined) ?? picked
  const row = await objectsFor(ctx).createFromInput(data, { fields: writeFields(info, data) })
  return serializeOne(ctx, row)
}

/** `PATCH <prefix>/<slug>/<id>`: partial update through `useModel`. */
export async function updateResource(ctx: ResourceContext, rawId: string, body: unknown): Promise<SerializedRow> {
  const info = resourceInfo(ctx.resource)
  const rowCtx = await authorizeRow(ctx, rawId)
  const picked = pickWritable(info, body)
  const hook = ctx.resource.options.beforeUpdate
  const data: object = (hook ? await hook(picked, rowCtx) : undefined) ?? picked
  const id = (rowCtx.row as AnyRow)[info.primaryKey] as string | number
  const row = await objectsFor(ctx).updateFromInput(id, data, { fields: writeFields(info, data) })
  return serializeOne(rowCtx, row)
}

/** `DELETE <prefix>/<slug>/<id>`: through `useModel` (delete signals fire). */
export async function deleteResource(ctx: ResourceContext, rawId: string): Promise<void> {
  const info = resourceInfo(ctx.resource)
  const rowCtx = await authorizeRow(ctx, rawId)
  await objectsFor(ctx).delete((rowCtx.row as AnyRow)[info.primaryKey] as string | number)
}

function fieldMeta(resource: ResourceDefinition, info: ResourceInfo, prefix: string): ResourceFieldMeta[] {
  return info.fields.map((field) => {
    if (!field.relation) return field
    const target = relationTargetKey(resource.table, field.key)
    const targetResource = target ? findResourceForTable(target.table) : undefined
    return {
      ...field,
      relation: { ...field.relation, model: targetResource?.slug ?? null },
      choicesUrl: targetResource ? resourceUrl(prefix, resource.slug, '_choices', field.key) : undefined,
    }
  })
}

/** `GET <prefix>/<slug>/_schema`: form metadata (the admin's widgets) for the visible fields. */
export async function resourceSchema(ctx: ResourceContext, prefix: string): Promise<ResourceSchema> {
  const info = resourceInfo(ctx.resource)
  const permissions = await describePermissions(ctx)
  if (!Object.values(permissions).some(Boolean)) {
    throw new ResourcePermissionError(Boolean(ctx.user), 'list', info.labelPlural.toLowerCase())
  }
  return {
    slug: ctx.resource.slug,
    label: info.label,
    labelPlural: info.labelPlural,
    primaryKey: info.primaryKey,
    displayField: info.model.meta.displayField,
    fields: fieldMeta(ctx.resource, info, prefix),
    permissions,
    searchFields: info.searchFields,
    filterFields: info.filterFields,
    orderingFields: info.orderingFields,
    ordering: info.ordering,
    perPage: info.perPage,
    maxPerPage: info.maxPerPage,
    pagination: info.pagination,
    endpoints: {
      list: resourceUrl(prefix, ctx.resource.slug),
      schema: resourceUrl(prefix, ctx.resource.slug, '_schema'),
    },
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, c => `\\${c}`)
}

/**
 * `GET <prefix>/<slug>/_choices/<field>`: `{ value, label }` options for a foreign key, read
 * through the resource that exposes the target table — its `list` permission and `scope` apply.
 */
export async function resourceChoices(
  ctx: ResourceContext,
  field: string,
  query: ResourceQuery,
): Promise<ResourceChoice[]> {
  const info = resourceInfo(ctx.resource)
  const meta = info.fields.find(f => f.key === field)
  const target = meta?.relation ? relationTargetKey(ctx.resource.table, field) : undefined
  const targetResource = target ? findResourceForTable(target.table) : undefined
  if (!target || !targetResource) {
    throw new ResourceRequestError(404, `"${field}" is not a foreign key to a published resource.`)
  }
  const targetCtx = { ...ctx, action: 'list', resource: targetResource, row: undefined } as unknown as ResourceContext
  const targetInfo = resourceInfo(targetResource)
  await authorize(targetCtx, targetInfo.labelPlural.toLowerCase())

  const columns = getTableColumns(targetResource.table) as Record<string, PgColumn>
  const valueCol = columns[target.key]!
  const labelCol = targetInfo.model.columns[targetInfo.model.meta.displayField] ?? valueCol
  const q = first(query['q'])?.trim().slice(0, 200)
  const ids = (first(query['ids']) ?? '').split(',').filter(Boolean)
    .map(id => (valueCol.dataType === 'number' ? Number(id) : id))
    .filter(id => typeof id === 'string' || Number.isInteger(id))
  const limit = Math.min(positiveInt(first(query['limit']), 'limit') ?? 50, 200)

  const search: SQL[] = []
  if (q) search.push(ilike(sql`${labelCol}::text`, `%${escapeLike(q)}%`))
  if (ids.length) search.push(inArray(valueCol, ids))
  const rows = await ctx.db
    .select({ value: valueCol, label: labelCol })
    .from(targetResource.table)
    .where(and(await resolveScope(targetCtx), search.length ? or(...search) : undefined))
    .orderBy(asc(labelCol))
    .limit(limit)
  // The target model policy's `view` rule, on the full stored rows.
  const visible = await filterViewRule(targetResource.table, resourceActor(ctx), rows as Record<string, unknown>[], { rowKey: 'value', column: target.key },
    values => ctx.db.select().from(targetResource.table).where(inArray(valueCol, values)) as Promise<Record<string, unknown>[]>)
  return visible.map(r => ({ value: r['value'] as string | number, label: String(r['label'] ?? r['value']) }))
}
