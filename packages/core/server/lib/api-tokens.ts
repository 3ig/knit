/**
 * API tokens: keys a script, a mobile app or another server sends as
 * `Authorization: Bearer knit_…` to act as a user. Framework-agnostic: the server and the
 * `manage createtoken` command both use it.
 *
 * Only the SHA-256 of a token is stored. A token is high-entropy random data, so a plain hash is
 * enough (no salt or slow hash needed) and lookups stay one indexed query.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import type { AuthAccess } from '../../shared/auth'
import { apiToken, user, type ApiTokenRow, type User } from '../database/schema'
import { ValidationError } from './models/errors'
import { resolveAccess } from './permissions'

type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>

/**
 * Every token starts with this, so a leaked one is easy to spot and to scan for.
 * @internal
 */
export const API_TOKEN_PREFIX = 'knit_'

/**
 * An API token as the pages and `GET /api/_knit/tokens` show it: never the token or its hash.
 * @internal
 */
export interface ApiTokenInfo {
  id: string
  name: string
  /** The first characters of the token. */
  start: string
  /** Permission codenames the token is narrowed to; `null` is everything its user may do. */
  permissions: string[] | null
  expiresAt: string | null
  lastUsedAt: string | null
  createdAt: string
}

/**
 * What `createApiToken()` takes.
 * @experimental
 */
export interface CreateApiTokenInput {
  /** The user the token acts as. */
  userId: string
  /** A label to tell tokens apart ("CI", "Mobile app"). */
  name: string
  /** Narrow the token to these permissions (`blog.view_post`); omit for everything its user may do. */
  permissions?: readonly string[] | null | undefined
  /** When the token stops working; omit for no expiry (unless `maxLifetimeDays` sets one). */
  expiresAt?: Date | null | undefined
  /** The longest lifetime allowed, in days (`knit.auth.apiTokens.maxLifetime`); 0 is no limit. */
  maxLifetimeDays?: number | undefined
}

/** @internal SHA-256 of a token, hex: what `knit_api_token.hash` holds. */
export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** @internal A new random token. */
export function generateApiToken(): string {
  return `${API_TOKEN_PREFIX}${randomBytes(30).toString('base64url')}`
}

/**
 * @internal
 * The API token in an `Authorization` header (`Bearer knit_…`), or `null` when the header carries
 * none. Other bearer schemes are left alone.
 */
export function bearerApiToken(authorization: string | null | undefined): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(authorization ?? '')
  const token = match?.[1]
  return token?.startsWith(API_TOKEN_PREFIX) ? token : null
}

/** @internal The public view of a token row. */
export function apiTokenInfo(row: ApiTokenRow): ApiTokenInfo {
  return {
    id: row.id,
    name: row.name,
    start: row.start,
    permissions: row.permissions ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * Creates a token for a user and returns it. The token itself is returned once and never stored:
 * show it to the user now.
 * @experimental
 * @example
 * const { token } = await createApiToken(db, { userId: bot.id, name: 'Nightly import', permissions: ['blog.add_post'] })
 */
export async function createApiToken(db: Db, input: CreateApiTokenInput): Promise<{ token: string, row: ApiTokenRow }> {
  const name = input.name.trim()
  if (!name) throw new ValidationError({ name: 'Give the token a name.' })
  if (name.length > 100) throw new ValidationError({ name: 'At most 100 characters.' })
  const max = input.maxLifetimeDays ?? 0
  const latest = max > 0 ? new Date(Date.now() + max * 86_400_000) : null
  let expiresAt = input.expiresAt ?? null
  if (expiresAt && expiresAt.getTime() <= Date.now()) throw new ValidationError({ expiresAt: 'Must be in the future.' })
  if (latest && expiresAt && expiresAt > latest) throw new ValidationError({ expiresAt: `At most ${max} day${max === 1 ? '' : 's'} from now.` })
  if (latest && !expiresAt) expiresAt = latest
  const permissions = input.permissions ? [...new Set(input.permissions)].sort() : null
  const token = generateApiToken()
  const [row] = await db.insert(apiToken).values({
    id: randomUUID(),
    userId: input.userId,
    name,
    start: token.slice(0, API_TOKEN_PREFIX.length + 6),
    hash: hashApiToken(token),
    permissions,
    expiresAt,
  }).returning()
  return { token, row: row! }
}

/**
 * A user's tokens that still work or have expired (revoked ones are left out), newest first.
 * @experimental
 */
export async function listApiTokens(db: Db, userId: string): Promise<ApiTokenRow[]> {
  return db.select().from(apiToken).where(and(eq(apiToken.userId, userId), isNull(apiToken.revokedAt))).orderBy(desc(apiToken.createdAt))
}

/**
 * Revokes a token: it stops working at once for writes, and within half a minute for reads.
 * With `userId`, only that user's token. Returns whether a token was revoked.
 * @experimental
 */
export async function revokeApiToken(db: Db, id: string, userId?: string): Promise<boolean> {
  const rows = await db.update(apiToken).set({ revokedAt: new Date() })
    .where(and(eq(apiToken.id, id), isNull(apiToken.revokedAt), ...(userId ? [eq(apiToken.userId, userId)] : [])))
    .returning({ id: apiToken.id })
  for (const [key, entry] of apiTokenCache) {
    if (entry.resolved.row.id === id) apiTokenCache.delete(key)
  }
  return rows.length > 0
}

/**
 * A token that authenticated a request: its row, its user and what it may do.
 * @internal
 */
export interface ResolvedApiToken {
  row: ApiTokenRow
  user: User
  access: AuthAccess
}

/**
 * @internal
 * Tokens looked up lately in this process, by hash. Reads may reuse an entry for half a minute
 * (the server decides); revoking a token here drops it at once.
 */
export const apiTokenCache = new Map<string, { at: number, resolved: ResolvedApiToken }>()

/**
 * @internal
 * What a token may do: its user's access, narrowed to the token's `permissions` when it has any.
 * A narrowed token is never a superuser, since a superuser passes every permission check.
 */
export function apiTokenAccess(access: AuthAccess, permissions: readonly string[] | null): AuthAccess {
  if (!permissions) return access
  const allowed = new Set(permissions)
  return { isSuperuser: false, isStaff: access.isStaff, permissions: access.permissions.filter(p => allowed.has(p)) }
}

/**
 * @internal
 * Looks a token up. `null` when it is unknown, revoked or expired, or its user is banned.
 */
export async function resolveApiToken(db: Db, token: string, now = new Date()): Promise<ResolvedApiToken | null> {
  const [found] = await db.select({ row: apiToken, user }).from(apiToken).innerJoin(user, eq(user.id, apiToken.userId)).where(eq(apiToken.hash, hashApiToken(token))).limit(1)
  if (!found) return null
  const { row } = found
  if (row.revokedAt || (row.expiresAt && row.expiresAt <= now) || found.user.banned) return null
  const access = apiTokenAccess(await resolveAccess(db, found.user), row.permissions ?? null)
  return { row, user: found.user, access }
}

/** @internal Records that a token was used, at most once a minute per token. */
export async function touchApiToken(db: Db, row: ApiTokenRow, now = new Date()): Promise<void> {
  if (row.lastUsedAt && now.getTime() - row.lastUsedAt.getTime() < 60_000) return
  row.lastUsedAt = now
  await db.update(apiToken).set({ lastUsedAt: now }).where(eq(apiToken.id, row.id))
}

/** Paths a token is refused on: the admin, sign-in, token management and the developer tools. */
const REFUSED = /^\/api\/(?:_admin|auth|_realtime|_knit\/(?:tokens|dev|setup))(?:\/|$|\?)/

/** @internal True when a token may not be used on `path`: these need a person at a browser. */
export function apiTokenRefusedOn(path: string): boolean {
  return REFUSED.test(path)
}
