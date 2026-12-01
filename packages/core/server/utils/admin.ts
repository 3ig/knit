import type { H3Event } from 'h3'
import type { PgColumn } from 'drizzle-orm/pg-core'
import type { AdminRow, AdminValidationIssue } from '../../shared/admin'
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
