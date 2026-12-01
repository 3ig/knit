/**
 * Auth contract shared by the server, the `useAuth()` composable and the account/admin pages
 * (`#knit/auth-types`). Pure functions only, so both sides answer `can()` identically.
 */
import type { KnitPermissionInput } from './knit-types'

export type { KnitAppLabel, KnitPermission, KnitPermissionInput } from './knit-types'

/** BetterAuth role that makes a user a superuser: every permission, full admin access. */
export const ADMIN_ROLE = 'admin'
/** BetterAuth role that lets a user enter the admin, limited by their permissions. */
export const STAFF_ROLE = 'staff'

/** The four permissions Knit creates for every registered admin model. */
export const MODEL_ACTIONS = ['view', 'add', 'change', 'delete'] as const
export type ModelAction = (typeof MODEL_ACTIONS)[number]

/** A user's effective access, computed on the server and exposed on the session as `access`. */
export interface AuthAccess {
  /** Role `admin` (and not banned): implicitly holds every permission. */
  isSuperuser: boolean
  /** Role `staff` (or superuser): may enter the admin, limited by permissions. */
  isStaff: boolean
  /** Effective permissions as `<app>.<codename>` strings, from direct grants and groups. */
  permissions: string[]
}

export const NO_ACCESS: AuthAccess = { isSuperuser: false, isStaff: false, permissions: [] }

/** BetterAuth stores multiple roles as a comma-separated string. */
export function hasRole(role: string | null | undefined, wanted: string): boolean {
  return (role ?? '').split(',').map(r => r.trim()).includes(wanted)
}

/** Adds or removes one role in BetterAuth's comma-separated role string. */
export function withRole(role: string | null | undefined, name: string, enabled: boolean): string {
  const roles = (role ?? '').split(',').map(r => r.trim()).filter(r => r && r !== name)
  if (enabled) roles.push(name)
  return roles.length ? roles.join(',') : 'user'
}

/** True if the permission is held; superusers hold every permission. */
export function accessHasPerm(access: AuthAccess | null | undefined, perm: KnitPermissionInput): boolean {
  if (!access) return false
  return access.isSuperuser || access.permissions.includes(perm)
}

/** True only if every permission is held. */
export function accessHasPerms(access: AuthAccess | null | undefined, perms: readonly KnitPermissionInput[]): boolean {
  return perms.every(perm => accessHasPerm(access, perm))
}

/** Superusers, and staff holding at least one permission, may enter the admin. */
export function accessCanEnterAdmin(access: AuthAccess | null | undefined): boolean {
  if (!access) return false
  return access.isSuperuser || (access.isStaff && access.permissions.length > 0)
}

/** Effective admin permissions of one user on one model. */
export interface AdminModelAccess {
  view: boolean
  add: boolean
  change: boolean
  delete: boolean
}

const APP_LABELS = Symbol.for('knit.appLabels')
type LabelStore = { [APP_LABELS]?: readonly string[] }

/**
 * Registers the project's app labels, one or more per layer, from
 * `knit: { app }` or the layer name. Done at startup on the server and in the browser; the build
 * checks that every table is named `<label>_<model>`.
 */
export function setAppLabels(labels: readonly string[]): void {
  // Longest first, so `shop_orders` wins over `shop` for `shop_orders_item`.
  ;(globalThis as LabelStore)[APP_LABELS] = [...new Set(labels)].sort((a, b) => b.length - a.length)
}

export function getAppLabels(): readonly string[] {
  return (globalThis as LabelStore)[APP_LABELS] ?? []
}

/**
 * `blog_post` → `{ app: 'blog', model: 'post' }`. The app is the longest registered label the
 * table name starts with (`shop_orders_item` → `shop_orders` / `item`); without registered labels,
 * the part before the first `_`. Tables without a prefix belong to `general`.
 */
export function modelIdentity(tableName: string): { app: string, model: string } {
  const label = getAppLabels().find(l => tableName.startsWith(`${l}_`) && tableName.length > l.length + 1)
  if (label) return { app: label, model: tableName.slice(label.length + 1) }
  const [prefix, ...rest] = tableName.split('_')
  return rest.length ? { app: prefix!, model: rest.join('_') } : { app: 'general', model: tableName }
}

/** `('blog_post', 'change')` → `blog.change_post`. */
export function modelPermission(tableName: string, action: ModelAction): string {
  const { app, model } = modelIdentity(tableName)
  return `${app}.${action}_${model}`
}

/** The user's access to one admin model; `change` implies `view`. */
export function adminModelAccess(access: AuthAccess | null | undefined, tableName: string): AdminModelAccess {
  const has = (action: ModelAction): boolean => accessHasPerm(access, modelPermission(tableName, action))
  const change = has('change')
  return { view: change || has('view'), add: has('add'), change, delete: has('delete') }
}

/** One row of `auth_permission`, as returned by the permission endpoints. */
export interface PermissionInfo {
  id: number
  app: string
  model: string | null
  codename: string
  /** `<app>.<codename>` */
  perm: string
  name: string
}

export interface GroupSummary {
  id: number
  name: string
  members: number
  permissions: number
}

export interface GroupDetail {
  id: number
  name: string
  permissionIds: number[]
  members: { id: string, name: string, email: string }[]
}

export interface UserSummary {
  id: string
  name: string
  email: string
  role: string | null
  banned: boolean
}

export interface UserAccessDetail {
  user: UserSummary & { emailVerified: boolean }
  groupIds: number[]
  permissionIds: number[]
  access: AuthAccess
}

export interface UserAccessUpdate {
  groupIds?: number[]
  permissionIds?: number[]
  staff?: boolean
  superuser?: boolean
}
