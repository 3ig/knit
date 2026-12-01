import type { H3Event } from 'h3'
import type { SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import type { AdminRow, AdminRowAccess, AdminValidationIssue } from '../../shared/admin'
import { buildWhere, checkPolicyRule, getModelMeta, PermissionDeniedError, policyApplies, policyContext, useModel as createModelService, type ModelService, type WhereInput } from '../lib/models'
import {
  getAdminModel,
  logAdminEntries,
  type AdminActionUser,
  type AdminDatabase,
  type AdminLogInput,
  type RegisteredAdminModel,
} from '../lib/admin'
import { introspectModel, type IntrospectedModel } from '../lib/admin/introspect'

/** @internal A registered admin model and its introspection, for the admin API handlers. */
export interface ResolvedAdminModel {
  model: RegisteredAdminModel
  info: IntrospectedModel
}

/** @internal Resolves `/api/_admin/[model]` to a registered model, or throws 404. */
export function resolveAdminModel(event: H3Event): ResolvedAdminModel {
  const slug = getRouterParam(event, 'model') ?? ''
  const model = getAdminModel(slug)
  if (!model) throw createError({ statusCode: 404, statusMessage: `Unknown admin model "${slug}"` })
  return { model, info: introspectModel(model) }
}

/** @internal Parses a path id into the primary key's JS type. */
export function parseAdminId(event: H3Event, column: PgColumn): string | number {
  const raw = decodeURIComponent(getRouterParam(event, 'id') ?? '')
  if (column.dataType === 'number') {
    const id = Number(raw)
    if (!Number.isInteger(id)) throw createError({ statusCode: 400, statusMessage: `Invalid id "${raw}"` })
    return id
  }
  if (!raw) throw createError({ statusCode: 400, statusMessage: 'Missing id' })
  return raw
}

/**
 * Throws 403 unless the current user may perform `action` on the model: the model's static
 * `permissions` config must allow it, and the user needs the matching model permission
 * (`<app>.<view|add|change|delete>_<model>`; superusers hold all). `create`/`update` are aliases
 * of `add`/`change`. The event defaults to the current request (`useEvent()`).
 */
export function assertAdminPermission(
  info: IntrospectedModel,
  action: 'view' | 'add' | 'change' | 'delete' | 'create' | 'update',
  event: H3Event = useEvent(),
): void {
  const modelAction = action === 'create' ? 'add' : action === 'update' ? 'change' : action
  const configured = modelAction === 'add'
    ? info.meta.permissions.create
    : modelAction === 'change'
      ? info.meta.permissions.update
      : modelAction === 'delete' ? info.meta.permissions.delete : true
  if (!configured) {
    throw createError({ statusCode: 403, statusMessage: `${modelAction} is disabled for ${info.meta.labelPlural}` })
  }
  // The admin guard resolves the session (with its effective permissions) before any handler runs.
  const session = event.context.authSession
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  const model = getAdminModel(info.meta.slug)
  if (!model || !effectiveAdminPermissions(session.access, model)[modelAction]) {
    throw createError({
      statusCode: 403,
      statusMessage: `You do not have permission to ${modelAction} ${info.meta.labelPlural.toLowerCase()}`,
    })
  }
}

/** @internal A 422 error carrying field `issues`, in the admin API's error shape. */
export function adminValidationError(issues: AdminValidationIssue[]): Error {
  return createError({ statusCode: 422, statusMessage: 'Validation failed', data: { issues } })
}

/** @internal Maps Postgres constraint violations to friendly 4xx errors. */
export function translateDbError(error: unknown, info: IntrospectedModel): never {
  const seen = new Set<unknown>()
  let current: unknown = error
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    const { code, detail, column, constraint } = current as {
      code?: string, detail?: string, column?: string, constraint?: string
    }
    if (code === '23505' || code === '23503' || code === '23502') {
      // Postgres reports the offending column in `column` (NOT NULL) or `detail` ("Key (slug)=(x) ...").
      const detailColumn = /Key \(([^)]+)\)/.exec(detail ?? '')?.[1]
      const sqlColumn = column ?? detailColumn
      const field = info.meta.fields.find(f => f.column === sqlColumn)
        ?? info.meta.fields
          .filter(f => (constraint ?? '').includes(f.column))
          .sort((a, b) => b.column.length - a.column.length)[0]
      const message = code === '23505'
        ? 'Must be unique; this value is already in use.'
        : code === '23503'
          ? 'References a record that does not exist (or is still referenced).'
          : 'This field is required.'
      if (field) throw adminValidationError([{ path: field.key, message }])
      throw createError({ statusCode: 409, statusMessage: detail ?? message })
    }
    current = (current as { cause?: unknown }).cause
  }
  throw error
}

/** `useDB()` typed for admin helpers and action handlers. */
export function useAdminDB(): AdminDatabase {
  return useDB() as unknown as AdminDatabase
}

/**
 * @internal
 * The signed-in user acting in the admin (cached per request by `getAuthSession`): a superuser, or
 * staff whose permissions the admin guard has already checked for this request.
 */
export async function adminActor(event: H3Event): Promise<AdminActionUser> {
  const { user } = await requireAdminAccess(event)
  return { id: user.id, email: user.email, name: user.name, ...(user.role !== undefined ? { role: user.role } : {}) }
}

/**
 * @internal
 * Trims a full row (e.g. from `useModel`) to the columns the admin shows, so `exclude`d
 * fields never leave the server.
 */
export function adminRowView(info: IntrospectedModel, row: object): AdminRow {
  const source = row as Record<string, unknown>
  return Object.fromEntries(Object.keys(info.columns).map(key => [key, source[key]])) as AdminRow
}

/** @internal How a row is labelled in history and messages: its display field, else `<Label> <id>`. */
export function adminRowRepr(info: IntrospectedModel, row: Record<string, unknown> | undefined, fallbackId: unknown): string {
  const value = row?.[info.meta.displayField]
  return value === null || value === undefined || value === '' ? `${info.meta.label} ${String(fallbackId)}` : String(value)
}

/** @internal Writes history entries for the signed-in admin. */
export async function adminLog(event: H3Event, entries: Omit<AdminLogInput, 'userId'>[]): Promise<void> {
  const actor = await adminActor(event)
  await logAdminEntries(useAdminDB(), entries.map(e => ({ ...e, userId: actor.id })))
}

/** @internal Parses ids from a request body into the primary key's JS type. */
export function parseAdminIds(raw: (string | number)[], column: PgColumn): (string | number)[] {
  const numeric = column.dataType === 'number'
  const ids = raw.map(id => (numeric ? Number(id) : String(id)))
  if (numeric && ids.some(id => !Number.isInteger(id))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id in selection' })
  }
  return ids
}

/** @internal Field keys whose values differ between two rows (dates compared by time). */
export function adminChangedFields(before: Record<string, unknown>, after: Record<string, unknown>, keys: string[]): string[] {
  const norm = (v: unknown): string => (v instanceof Date ? v.toISOString() : JSON.stringify(v ?? null))
  return keys.filter(k => k in after && norm(before[k]) !== norm(after[k]))
}

// --- Row-level policy (defineModelMeta(table, { policy })) ---

/**
 * @internal The model service acting as the signed-in user: the model's row-level policy applies
 * (reads scoped, writes checked against the locked row).
 */
export async function adminObjects<T extends PgTable>(event: H3Event, table: T): Promise<ModelService<T>> {
  return createModelService(table, { db: useDB(), actor: await requestActor(event) })
}

/** @internal The policy's `scope` as SQL, for the admin's own queries; `undefined` when no policy applies. */
export async function adminScope(event: H3Event, table: PgTable): Promise<SQL | undefined> {
  const policy = getModelMeta(table).policy
  const actor = await requestActor(event)
  if (!policyApplies(policy, actor) || !policy.scope) return undefined
  return buildWhere(table, await policy.scope(policyContext(actor)) as WhereInput<PgTable> | undefined)
}

/**
 * @internal Per-row `{ change, delete }` for `rows` (by primary key), when a policy applies to the
 * user; `undefined` otherwise. Rules see the full stored rows, not the admin's trimmed columns.
 */
export async function adminRowAccess(event: H3Event, table: PgTable, primaryKey: string, rows: readonly AdminRow[]): Promise<Record<string, AdminRowAccess> | undefined> {
  const actor = await requestActor(event)
  if (!policyApplies(getModelMeta(table).policy, actor) || !rows.length) return undefined
  const objects = createModelService(table, { db: useDB(), actor })
  const full = await createModelService(table, { db: useDB() }).find({ where: { [primaryKey]: rows.map(r => r[primaryKey]) } as WhereInput<PgTable> })
  const access: Record<string, AdminRowAccess> = {}
  for (const row of full) {
    access[String((row as Record<string, unknown>)[primaryKey])] = { change: await objects.can('change', row), delete: await objects.can('delete', row) }
  }
  return access
}

/**
 * @internal Throws 404 when `row` is outside the policy's scope or view rule, and 403 when `action`
 * (`change` or `delete`) is refused: for admin handlers that read or write without `useModel`.
 */
export async function assertAdminRowAllowed(event: H3Event, table: PgTable, primaryKey: string, row: AdminRow, action: 'view' | 'change' | 'delete'): Promise<void> {
  const actor = await requestActor(event)
  const policy = getModelMeta(table).policy
  if (!policyApplies(policy, actor)) return
  const objects = createModelService(table, { db: useDB(), actor })
  const id = row[primaryKey] as string | number
  if (!(await objects.exists({ [primaryKey]: id } as WhereInput<PgTable>))) throw createError({ statusCode: 404, statusMessage: `${getModelMeta(table).verboseName} not found` })
  const [full] = await createModelService(table, { db: useDB() }).find({ where: { [primaryKey]: id } as WhereInput<PgTable> })
  if (!full || !(await objects.can('view', full))) throw createError({ statusCode: 404, statusMessage: `${getModelMeta(table).verboseName} not found` })
  if (action !== 'view' && !(await objects.can(action, full))) throw new PermissionDeniedError(getModelMeta(table).verboseName, action)
}

/**
 * @internal Checks inline child rows against the child model's own policy before `applyRelated` writes
 * them without `useModel`: changed and deleted children must pass `change`/`delete` (404 when the user
 * may not see them), new ones `create`; new children get `assignOwner` like any created row.
 */
export async function assertAdminInlinesAllowed(event: H3Event, inlines: readonly { inline: { table: PgTable, info: IntrospectedModel }, inserts: Record<string, unknown>[], updates: { pk: string | number }[], deleted: (string | number)[] }[]): Promise<void> {
  const actor = await requestActor(event)
  for (const { inline, inserts, updates, deleted } of inlines) {
    const policy = getModelMeta(inline.table).policy
    if (!policyApplies(policy, actor)) continue
    const label = getModelMeta(inline.table).verboseName
    const objects = createModelService(inline.table, { db: useDB(), actor })
    const primaryKey = inline.info.meta.primaryKey
    const ids = [...updates.map(u => u.pk), ...deleted]
    const rows = ids.length ? await createModelService(inline.table, { db: useDB() }).find({ where: { [primaryKey]: ids } as WhereInput<PgTable> }) : []
    const byId = new Map(rows.map(row => [String((row as Record<string, unknown>)[primaryKey]), row]))
    const visible = ids.length ? new Set((await objects.find({ where: { [primaryKey]: ids } as WhereInput<PgTable> })).map(row => String((row as Record<string, unknown>)[primaryKey]))) : new Set<string>()
    for (const [id, action] of [...updates.map(u => [u.pk, 'change'] as const), ...deleted.map(d => [d, 'delete'] as const)]) {
      const row = byId.get(String(id))
      if (!row) continue // gone already: applyRelated reports it
      if (!visible.has(String(id)) || !(await objects.can('view', row))) throw createError({ statusCode: 404, statusMessage: `${label} not found` })
      if (!(await objects.can(action, row))) throw new PermissionDeniedError(label, action)
    }
    for (const values of inserts) {
      if (policy.assignOwner && actor.user && (values[policy.assignOwner] === undefined || values[policy.assignOwner] === null)) values[policy.assignOwner] = actor.user.id
      if (!(await checkPolicyRule(policy.create, policyContext(actor, { values: values as never })))) throw new PermissionDeniedError(label, 'create')
    }
  }
}
