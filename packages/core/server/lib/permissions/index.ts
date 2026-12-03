/**
 * Groups & permissions. Framework-agnostic: every
 * function takes the Drizzle database, so Nitro and the `manage` CLI share it.
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import {
  ADMIN_ROLE,
  MODEL_ACTIONS,
  NO_ACCESS,
  STAFF_ROLE,
  accessHasPerm,
  accessHasPerms,
  hasRole,
  modelIdentity,
  type AuthAccess,
  type PermissionInfo,
} from '../../../shared/auth'
import {
  authGroupPermissions,
  authPermission,
  authUserGroups,
  authUserPermissions,
} from '../../database/schema'
import type { AdminCustomPermission, RegisteredAdminModel } from '../admin/registry'
import { knitError } from '../../../shared/errors'
import { getModelMeta } from '../models'

export {
  ADMIN_ROLE,
  MODEL_ACTIONS,
  NO_ACCESS,
  STAFF_ROLE,
  accessCanEnterAdmin,
  accessHasPerm,
  accessHasPerms,
  adminModelAccess,
  hasRole,
  modelIdentity,
  modelPermission,
  withRole,
  type AdminModelAccess,
  type AuthAccess,
  type ModelAction,
  type PermissionInfo,
} from '../../../shared/auth'

type Db<T extends Record<string, unknown>> = PgDatabase<PgQueryResultHKT, T>

/** The subset of a BetterAuth user that decides access. */
export interface PermissionSubject {
  /** The user's id. */
  id: string
  /** Better Auth role string (comma-separated roles); `admin` makes a superuser, `staff` a staff user. */
  role?: string | null | undefined
  /** Banned users have no access at all. */
  banned?: boolean | null | undefined
}

/** A permission to create in `auth_permission`, as computed by `permissionDefinitions`. */
export interface PermissionDefinition {
  /** App label, e.g. `blog`. */
  app: string
  /** Model name within the app, e.g. `post`; `null` for app-wide permissions. */
  model: string | null
  /** e.g. `change_post`, `publish_post`. */
  codename: string
  /** Human description, e.g. "Can change post". */
  name: string
}

/** Splits `blog.publish_post` into its app label and codename. */
export function parsePerm(perm: string): { app: string, codename: string } {
  const dot = perm.indexOf('.')
  if (dot <= 0 || dot === perm.length - 1) {
    throw knitError('KNIT_E1901', `[knit:permissions] "${perm}" is not a permission; use "<app>.<codename>", e.g. "blog.change_post".`)
  }
  return { app: perm.slice(0, dot), codename: perm.slice(dot + 1) }
}

const CODENAME_RE = /^[a-z][a-z0-9_]*$/

function customDefinition(app: string, model: string, label: string, custom: AdminCustomPermission): PermissionDefinition {
  const spec = typeof custom === 'string' ? { codename: custom } : custom
  if (!CODENAME_RE.test(spec.codename)) {
    throw knitError('KNIT_E1902', `[knit:permissions] Invalid custom permission codename "${spec.codename}" on ${app}_${model}; use snake_case.`)
  }
  return {
    app,
    model,
    codename: spec.codename,
    name: spec.name ?? `Can ${spec.codename.replace(/_/g, ' ')} (${label.toLowerCase()})`,
  }
}

/** @internal Default (view/add/change/delete) plus custom permissions for each registered admin model. */
export function permissionDefinitions(models: readonly RegisteredAdminModel[]): PermissionDefinition[] {
  const definitions = new Map<string, PermissionDefinition>()
  for (const entry of models) {
    const { app, model } = modelIdentity(entry.tableName)
    const label = entry.config.label
    for (const action of MODEL_ACTIONS) {
      const codename = `${action}_${model}`
      definitions.set(`${app}.${codename}`, { app, model, codename, name: `Can ${action} ${label.toLowerCase()}` })
    }
    for (const custom of entry.config.customPermissions ?? []) {
      const definition = customDefinition(app, model, label, custom)
      definitions.set(`${app}.${definition.codename}`, definition)
    }
    // Soft-delete models: removing a row for good is a permission of its own.
    if (getModelMeta(entry.table).softDelete) {
      const codename = `hard_delete_${model}`
      definitions.set(`${app}.${codename}`, { app, model, codename, name: `Can permanently delete ${label.toLowerCase()}` })
    }
  }
  return [...definitions.values()]
}

/**
 * Creates missing `auth_permission` rows for every registered admin model and refreshes names.
 * Stale permissions are kept.
 */
export async function syncPermissions<T extends Record<string, unknown>>(
  db: Db<T>,
  models: readonly RegisteredAdminModel[],
): Promise<{ created: number, total: number }> {
  const definitions = permissionDefinitions(models)
  if (!definitions.length) return { created: 0, total: 0 }
  const before = await db.select({ value: sql<number>`count(*)::int` }).from(authPermission)
  await db
    .insert(authPermission)
    .values(definitions)
    .onConflictDoUpdate({
      target: [authPermission.app, authPermission.codename],
      set: { name: sql`excluded.name`, model: sql`excluded.model` },
    })
  const after = await db.select({ value: sql<number>`count(*)::int` }).from(authPermission)
  return { created: (after[0]?.value ?? 0) - (before[0]?.value ?? 0), total: definitions.length }
}

/** Every permission row, ordered by app, model and codename. */
export async function listPermissions<T extends Record<string, unknown>>(db: Db<T>): Promise<PermissionInfo[]> {
  const rows = await db
    .select()
    .from(authPermission)
    .orderBy(asc(authPermission.app), asc(authPermission.model), asc(authPermission.codename))
  return rows.map(r => ({
    id: r.id,
    app: r.app,
    model: r.model,
    codename: r.codename,
    perm: `${r.app}.${r.codename}`,
    name: r.name,
  }))
}

/** @internal `<app>.<codename>` strings granted to a user directly or through any of their groups. */
export async function loadUserPermissions<T extends Record<string, unknown>>(db: Db<T>, userId: string): Promise<string[]> {
  const perm = sql<string>`${authPermission.app} || '.' || ${authPermission.codename}`
  const direct = db
    .select({ perm })
    .from(authUserPermissions)
    .innerJoin(authPermission, eq(authPermission.id, authUserPermissions.permissionId))
    .where(eq(authUserPermissions.userId, userId))
  const viaGroups = db
    .select({ perm })
    .from(authUserGroups)
    .innerJoin(authGroupPermissions, eq(authGroupPermissions.groupId, authUserGroups.groupId))
    .innerJoin(authPermission, eq(authPermission.id, authGroupPermissions.permissionId))
    .where(eq(authUserGroups.userId, userId))
  const rows = await direct.union(viaGroups)
  return rows.map(r => r.perm).sort()
}

/**
 * The user's effective access.
 * Banned users have no access at all.
 */
export async function resolveAccess<T extends Record<string, unknown>>(
  db: Db<T>,
  subject: PermissionSubject | null | undefined,
): Promise<AuthAccess> {
  if (!subject || subject.banned) return { ...NO_ACCESS, permissions: [] }
  const isSuperuser = hasRole(subject.role, ADMIN_ROLE)
  const isStaff = isSuperuser || hasRole(subject.role, STAFF_ROLE)
  const permissions = isSuperuser
    ? (await listPermissions(db)).map(p => p.perm)
    : await loadUserPermissions(db, subject.id)
  return { isSuperuser, isStaff, permissions }
}

/** True if the user holds the permission. */
export async function userHasPerm<T extends Record<string, unknown>>(
  db: Db<T>,
  subject: PermissionSubject | null | undefined,
  perm: string,
): Promise<boolean> {
  parsePerm(perm)
  if (!subject || subject.banned) return false
  if (hasRole(subject.role, ADMIN_ROLE)) return true
  return accessHasPerm(await resolveAccess(db, subject), perm)
}

/** True only if the user holds every permission. */
export async function userHasPerms<T extends Record<string, unknown>>(
  db: Db<T>,
  subject: PermissionSubject | null | undefined,
  perms: readonly string[],
): Promise<boolean> {
  perms.forEach(parsePerm)
  if (!subject || subject.banned) return false
  if (hasRole(subject.role, ADMIN_ROLE)) return true
  return accessHasPerms(await resolveAccess(db, subject), perms)
}

/** Resolves `<app>.<codename>` strings to permission ids; throws on unknown permissions. */
export async function permissionIds<T extends Record<string, unknown>>(db: Db<T>, perms: readonly string[]): Promise<number[]> {
  if (!perms.length) return []
  const wanted = perms.map(parsePerm)
  const rows = await db
    .select({ id: authPermission.id, app: authPermission.app, codename: authPermission.codename })
    .from(authPermission)
    .where(inArray(authPermission.codename, wanted.map(w => w.codename)))
  const ids: number[] = []
  for (const w of wanted) {
    const row = rows.find(r => r.app === w.app && r.codename === w.codename)
    if (!row) throw knitError('KNIT_E1903', `[knit:permissions] Unknown permission "${w.app}.${w.codename}".`)
    ids.push(row.id)
  }
  return ids
}

/**
 * Replaces a group's permissions with `ids` (in one transaction).
 *
 * @param ids - Permission ids; resolve `<app>.<codename>` strings with `permissionIds`.
 * @example
 * ```ts
 * const [editors] = await db.insert(authGroup).values({ name: 'Editors' }).returning()
 * await setGroupPermissions(db, editors.id, await permissionIds(db, ['blog.change_post', 'blog.publish_post']))
 * ```
 */
export async function setGroupPermissions<T extends Record<string, unknown>>(
  db: Db<T>,
  groupId: number,
  ids: readonly number[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(authGroupPermissions).where(eq(authGroupPermissions.groupId, groupId))
    if (ids.length) {
      await tx.insert(authGroupPermissions).values([...new Set(ids)].map(permissionId => ({ groupId, permissionId })))
    }
  })
}

/** Replaces a user's direct permissions. */
export async function setUserPermissions<T extends Record<string, unknown>>(
  db: Db<T>,
  userId: string,
  ids: readonly number[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(authUserPermissions).where(eq(authUserPermissions.userId, userId))
    if (ids.length) {
      await tx.insert(authUserPermissions).values([...new Set(ids)].map(permissionId => ({ userId, permissionId })))
    }
  })
}

/** Replaces a user's groups. */
export async function setUserGroups<T extends Record<string, unknown>>(
  db: Db<T>,
  userId: string,
  groupIds: readonly number[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(authUserGroups).where(eq(authUserGroups.userId, userId))
    if (groupIds.length) {
      await tx.insert(authUserGroups).values([...new Set(groupIds)].map(groupId => ({ userId, groupId })))
    }
  })
}

/**
 * Adds one group membership if missing.
 *
 * @example
 * ```ts
 * await addUserToGroup(db, user.id, editors.id)
 * await userHasPerm(db, user, 'blog.publish_post') // true
 * ```
 */
export async function addUserToGroup<T extends Record<string, unknown>>(db: Db<T>, userId: string, groupId: number): Promise<void> {
  await db.insert(authUserGroups).values({ userId, groupId }).onConflictDoNothing()
}

/** Removes one group membership. */
export async function removeUserFromGroup<T extends Record<string, unknown>>(db: Db<T>, userId: string, groupId: number): Promise<void> {
  await db.delete(authUserGroups).where(and(eq(authUserGroups.userId, userId), eq(authUserGroups.groupId, groupId)))
}
