import type { H3Event } from 'h3'
import type { PgColumn } from 'drizzle-orm/pg-core'
import type { AdminValidationIssue } from '../../shared/admin'
import {
  getAdminModel,
  logAdminEntries,
  type AdminActionUser,
  type AdminDatabase,
  type AdminLogInput,
  type RegisteredAdminModel,
} from '../lib/admin'
import { introspectModel, type IntrospectedModel } from '../lib/admin/introspect'

export interface ResolvedAdminModel {
  model: RegisteredAdminModel
  info: IntrospectedModel
}

/** Resolves `/api/_admin/[model]` to a registered model, or throws 404. */
export function resolveAdminModel(event: H3Event): ResolvedAdminModel {
  const slug = getRouterParam(event, 'model') ?? ''
  const model = getAdminModel(slug)
  if (!model) throw createError({ statusCode: 404, statusMessage: `Unknown admin model "${slug}"` })
  return { model, info: introspectModel(model) }
}

/** Parses a path id into the primary key's JS type. */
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

export function assertAdminPermission(info: IntrospectedModel, action: 'create' | 'update' | 'delete'): void {
  if (!info.meta.permissions[action]) {
    throw createError({ statusCode: 403, statusMessage: `${action} is disabled for ${info.meta.labelPlural}` })
  }
}

export function adminValidationError(issues: AdminValidationIssue[]): Error {
  return createError({ statusCode: 422, statusMessage: 'Validation failed', data: { issues } })
}

/** Maps Postgres constraint violations to friendly 4xx errors. */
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

/** The signed-in admin (cached per request by `getAuthSession`). */
export async function adminActor(event: H3Event): Promise<AdminActionUser> {
  const { user } = await requireAdmin(event)
  return { id: user.id, email: user.email, name: user.name, role: user.role }
}

/** How a row is labelled in history and messages (Django: `str(obj)`). */
export function adminRowRepr(info: IntrospectedModel, row: Record<string, unknown> | undefined, fallbackId: unknown): string {
  const value = row?.[info.meta.displayField]
  return value === null || value === undefined || value === '' ? `${info.meta.label} ${String(fallbackId)}` : String(value)
}

/** Writes history entries for the signed-in admin. */
export async function adminLog(event: H3Event, entries: Omit<AdminLogInput, 'userId'>[]): Promise<void> {
  const actor = await adminActor(event)
  await logAdminEntries(useAdminDB(), entries.map(e => ({ ...e, userId: actor.id })))
}

/** Parses ids from a request body into the primary key's JS type. */
export function parseAdminIds(raw: (string | number)[], column: PgColumn): (string | number)[] {
  const numeric = column.dataType === 'number'
  const ids = raw.map(id => (numeric ? Number(id) : String(id)))
  if (numeric && ids.some(id => !Number.isInteger(id))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id in selection' })
  }
  return ids
}

/** Field keys whose values differ between two rows (dates compared by time). */
export function adminChangedFields(before: Record<string, unknown>, after: Record<string, unknown>, keys: string[]): string[] {
  const norm = (v: unknown): string => (v instanceof Date ? v.toISOString() : JSON.stringify(v ?? null))
  return keys.filter(k => k in after && norm(before[k]) !== norm(after[k]))
}
