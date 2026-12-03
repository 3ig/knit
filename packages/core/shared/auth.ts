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
/** One of the default model permissions: `view`, `add`, `change` or `delete`. */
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

/** The access of an anonymous or banned user: no permissions, not staff, not superuser. */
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
  /** May list and open the model's rows (also true with `change`). */
  view: boolean
  /** May create rows. */
  add: boolean
  /** May edit rows and run the model's actions. */
  change: boolean
  /** May delete rows. */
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

/** The app labels registered with `setAppLabels`, longest first. */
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

/**
 * `'blog_post'` → `blog.hard_delete_post`: the permission `useModel(table).hardDelete()` needs for a
 * soft-delete model (created at startup for every registered soft-delete model).
 */
export function hardDeletePermission(tableName: string): string {
  const { app, model } = modelIdentity(tableName)
  return `${app}.hard_delete_${model}`
}

/** The user's access to one admin model; `change` implies `view`. */
export function adminModelAccess(access: AuthAccess | null | undefined, tableName: string): AdminModelAccess {
  const has = (action: ModelAction): boolean => accessHasPerm(access, modelPermission(tableName, action))
  const change = has('change')
  return { view: change || has('view'), add: has('add'), change, delete: has('delete') }
}

/** One row of `auth_permission`, as returned by the permission endpoints. */
export interface PermissionInfo {
  /** Row id. */
  id: number
  /** App label, e.g. `blog`. */
  app: string
  /** Model name within the app, e.g. `post`; `null` for app-wide permissions. */
  model: string | null
  /** e.g. `change_post`, `publish_post`. */
  codename: string
  /** `<app>.<codename>` */
  perm: string
  /** Human description, e.g. "Can change post". */
  name: string
}

/** @internal A group in the admin's group list (`GET /api/_knit/auth/groups`). */
export interface GroupSummary {
  /** Group id. */
  id: number
  /** Group name. */
  name: string
  /** Number of users in the group. */
  members: number
  /** Number of permissions the group grants. */
  permissions: number
}

/** @internal One group with its permissions and members (`GET /api/_knit/auth/groups/:id`). */
export interface GroupDetail {
  /** Group id. */
  id: number
  /** Group name. */
  name: string
  /** Ids of the permissions the group grants. */
  permissionIds: number[]
  /** Users in the group. */
  members: { id: string, name: string, email: string }[]
}

/** @internal A user in the admin's user list (`GET /api/_knit/auth/users`). */
export interface UserSummary {
  /** User id. */
  id: string
  /** Display name. */
  name: string
  /** Email address. */
  email: string
  /** Better Auth role string. */
  role: string | null
  /** Whether the user is banned. */
  banned: boolean
  /** Whether the user has turned on two-factor authentication (in the list; the detail has `signIn.twoFactor`). */
  twoFactor?: boolean
}

/** @internal One user's groups, direct permissions and effective access (`GET /api/_knit/auth/users/:id`). */
export interface UserAccessDetail {
  /** The user. */
  user: UserSummary & { emailVerified: boolean }
  /** Ids of the user's groups. */
  groupIds: number[]
  /** Ids of the permissions granted to the user directly. */
  permissionIds: number[]
  /** The user's effective access. */
  access: AuthAccess
  /** How the user can sign in: a password, linked providers, two-factor and passkeys. */
  signIn: UserSignInMethods
  /** The organizations the user belongs to, with their role in each (empty while organizations are off). */
  memberships: UserMembership[]
}

/** @internal One of a user's organization memberships, for the admin's user screen. */
export interface UserMembership {
  /** The `auth_member` row's id. */
  id: string
  organizationId: string
  organizationName: string
  /** `owner`, `admin` or `member` (comma-separated for several). */
  role: string
}

/** @internal A user's sign-in methods, for the admin's user screen. */
export interface UserSignInMethods {
  /** The user has a password. */
  password: boolean
  /** Linked provider ids (`github`, `oidc`, …). */
  providers: string[]
  /** Two-factor authentication is on. */
  twoFactor: boolean
  /** Number of registered passkeys. */
  passkeys: number
}

/** @internal Body of `PUT /api/_knit/auth/users/:id`; omitted fields stay unchanged. */
export interface UserAccessUpdate {
  /** Replaces the user's groups. */
  groupIds?: number[]
  /** Replaces the user's direct permissions. */
  permissionIds?: number[]
  /** Grants or removes the `staff` role. */
  staff?: boolean
  /** Grants or removes the `admin` (superuser) role. Superusers only. */
  superuser?: boolean
}

/**
 * Whether a `Cookie` header carries a BetterAuth session cookie. Without one nobody is signed in,
 * so the session needs no lookup.
 */
export function hasSessionCookie(cookieHeader: string | null | undefined): boolean {
  return Boolean(cookieHeader) && /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(cookieHeader!)
}

const SESSION_CACHE_COOKIE = /^(?:__Secure-)?better-auth\.session_data(?:\.\d+)?$/

/**
 * @internal `Set-Cookie` values that drop the session cache cookies a request carried or its
 * response sets (see `knit.auth.sessionCache`). Sent last on every write, so the user's next read
 * asks the database and they always see what they just changed.
 */
export function sessionCacheExpiry(cookieHeader: string | null | undefined, responseCookies: readonly string[] = []): string[] {
  const names = new Set<string>()
  for (const part of (cookieHeader ?? '').split(';')) names.add(part.slice(0, Math.max(0, part.indexOf('='))).trim())
  for (const cookie of responseCookies) {
    const pair = cookie.split(';')[0] ?? ''
    names.add(pair.slice(0, Math.max(0, pair.indexOf('='))).trim())
  }
  return [...names]
    .filter(name => SESSION_CACHE_COOKIE.test(name))
    .map(name => `${name}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${name.startsWith('__Secure-') ? '; Secure' : ''}`)
}
