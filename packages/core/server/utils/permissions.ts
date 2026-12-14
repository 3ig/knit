import type { H3Event } from 'h3'
import type { AdminPermissions } from '../../shared/admin'
import { adminModelAccess, type AdminModelAccess, type AuthAccess, type ModelAction } from '../../shared/auth'
import { getAdminModels, type RegisteredAdminModel } from '../lib/admin'
import { listPermissions, syncPermissions } from '../lib/permissions'

let _synced: Promise<void> | undefined

/**
 * @internal
 * Resolves once `auth_permission` holds the permissions of every registered admin model
 * (started at boot by the auth plugin).
 */
export function usePermissionsSynced(): Promise<void> {
  _synced ??= (async () => {
    await useKnitReady()
    const { created } = await syncPermissions(useDB(), getAdminModels())
    if (created) useLogger('auth').info(`Created ${created} permission(s).`)
  })().catch((error: unknown) => {
    _synced = undefined // retry on the next call
    throw error
  })
  return _synced
}

/**
 * A user's effective permissions on one admin model: their view/add/change/delete grants,
 * narrowed by the model's static `permissions` config. Superusers get the static config.
 */
export function effectiveAdminPermissions(access: AuthAccess, model: RegisteredAdminModel): AdminModelAccess {
  const granted = adminModelAccess(access, model.tableName)
  const configured = model.config.permissions
  return {
    view: granted.view,
    // With an `addPage`, adding happens there; the generic create API still checks `permissions.create`.
    add: granted.add && (Boolean(model.config.addPage) || (configured?.create ?? true)),
    change: granted.change && (configured?.update ?? true),
    delete: granted.delete && (configured?.delete ?? true),
  }
}

/** @internal The admin UI's `{ create, update, delete }` flags for an effective access. */
export function toAdminPermissions(access: AdminModelAccess): AdminPermissions {
  return { create: access.add, update: access.change, delete: access.delete }
}

/** Effective admin permissions of the current request's user on a model. */
export async function getAdminModelAccess(event: H3Event, model: RegisteredAdminModel): Promise<AdminModelAccess> {
  return effectiveAdminPermissions(await getAuthAccess(event), model)
}

/** @internal Which model permission an `/api/_admin/<model>/…` request needs, by HTTP method. */
export function adminActionForRequest(method: string, subpath: string): ModelAction {
  switch (method.toUpperCase()) {
    case 'GET':
    case 'HEAD':
    case 'OPTIONS':
      return 'view'
    case 'POST':
      return subpath ? 'change' : 'add'
    case 'DELETE':
      return 'delete'
    default:
      return 'change'
  }
}

/**
 * Anti-escalation for the permission pages: a non-superuser may only grant permissions they
 * hold themselves. `ids` are the permission ids being added.
 */
export async function assertCanGrantPermissions(access: AuthAccess, ids: readonly number[]): Promise<void> {
  if (access.isSuperuser || !ids.length) return
  const held = new Set(access.permissions)
  const rows = await listPermissions(useDB())
  const missing = rows.filter(r => ids.includes(r.id) && !held.has(r.perm)).map(r => r.perm)
  if (missing.length) {
    throw createError({ statusCode: 403, statusMessage: `You cannot grant permissions you do not have: ${missing.join(', ')}` })
  }
}

/** @internal Parses a positive integer route param (group ids), or throws 400. */
export function parseGroupId(raw: string | undefined): number {
  const id = Number(raw)
  if (!Number.isInteger(id) || id < 1) throw createError({ statusCode: 400, statusMessage: `Invalid group id "${raw}"` })
  return id
}

/** @internal Splits an `/api/_admin/<slug>/<rest>` path; `slug` is empty for the admin index. */
export function parseAdminPath(path: string): { slug: string, subpath: string } {
  const pathname = path.split('?')[0]!.replace(/^\/api\/_admin\/?/, '')
  const [slug = '', ...rest] = pathname.split('/')
  return { slug: decodeURIComponent(slug), subpath: rest.join('/') }
}
