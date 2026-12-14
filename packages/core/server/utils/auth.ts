import type { H3Event } from 'h3'
import { accessCanEnterAdmin, accessHasPerm, accessHasPerms, hasSessionCookie, NO_ACCESS, type AuthAccess, type KnitPermissionInput } from '../../shared/auth'
import { ADMIN_ROLE, createAuth, hasRole, type AuthSession } from '../lib/auth'
import { apiTokenCache, apiTokenRefusedOn, bearerApiToken, hashApiToken, resolveApiToken, touchApiToken } from '../lib/api-tokens'
import { rateLimitSettings } from '../lib/rate-limit'
import { userHasPerm, userHasPerms, type PermissionSubject } from '../lib/permissions'
import { needsTwoFactorEnrolment, signUpAllowed } from '../../shared/sign-in'
import type { ActorOrganization } from '../lib/models'
import type { ApiTokenRow } from '../database/schema'
import { activeOrganizationIdOf, resolveActorOrganization } from '../lib/organizations'

type ServerAuth = ReturnType<typeof createAuth<Knit.Schema>>

let _auth: ServerAuth | undefined

const DEV_SECRET = 'knit-insecure-dev-secret-change-me-0123456789'

/** Singleton BetterAuth instance bound to `useDB()`. */
export function useServerAuth(): ServerAuth {
  if (!_auth) {
    const config = useKnitConfig()
    // Production without a secret never gets here: server/plugins/0.config.ts stops startup.
    let secret = config.betterAuth.secret
    if (!secret) {
      useLogger('auth').warn('NUXT_BETTER_AUTH_SECRET is not set; using an insecure development secret.')
      secret = DEV_SECRET
    }
    const accounts = useAppConfig().knit?.accounts
    _auth = createAuth({
      db: useDB(),
      secret,
      baseURL: config.betterAuth.url,
      siteUrl: config.knit.siteUrl,
      // Origins Knit's CSRF guard trusts may call BetterAuth too (its own origin check).
      trustedOrigins: trustedRequestOrigins(),
      providers: config.knit.auth.providers,
      oidc: config.knit.auth.oidc,
      twoFactor: config.knit.auth.twoFactor,
      sessionCache: config.knit.auth.sessionCache,
      organizations: config.knit.auth.organizations,
      siteName: config.betterAuth.appName,
      requireEmailVerification: config.betterAuth.requireEmailVerification,
      rateLimit: config.betterAuth.rateLimit,
      rateLimitStore: () => rateLimitSettings().store,
      // Off unless the account pages are on and allowSignup is true: email, social and OIDC sign-up alike.
      disableSignUp: !signUpAllowed(accounts),
      // BetterAuth's lines in Knit's log format. Without NUXT_BETTER_AUTH_URL, dev derives the URL
      // from each request (as intended), so its "Base URL is not set" warning is dropped there;
      // `pnpm manage check --deploy` flags the missing URL for production.
      log(level, message, ...args) {
        if (import.meta.dev && message.includes('Base URL is not set')) return
        const text = message.replace(/^\[better-auth\]\s*/i, '')
        const logger = useLogger('auth').withMetadata(args.length ? { details: args } : {})
        if (level === 'error') logger.error(text)
        else if (level === 'warn') logger.warn(text)
        else if (level === 'info') logger.info(text)
        else logger.debug(text)
      },
    })
  }
  return _auth
}

/** Returns the current session (or `null`), cached per request. Includes `access` (permissions). */
export async function getAuthSession(event: H3Event): Promise<AuthSession | null> {
  if (event.context.authSession !== undefined) return event.context.authSession
  const token = requestApiToken(event)
  const result = token ? await readTokenSession(event, token) : await readSession(event)
  // Resolved with the session, so the model layer's request context (plain `useModel` writes,
  // signals, history) knows the organization without another await.
  event.context.authOrganization = await sessionOrganization(result ?? null)
  event.context.authSession = result ?? null
  // Every later log line of this request carries the user (see plugins/0.logger.ts).
  if (result) event.context.logger?.withContext({ userId: result.user.id })
  return event.context.authSession
}

/**
 * Reads may use the session cookie cache (`knit.auth.sessionCache`); writes and the admin and
 * `_knit` APIs always ask the database, so a ban, a revoked session or a changed permission
 * applies to them at once.
 */
function sessionMayBeCached(event: H3Event): boolean {
  if (event.method !== 'GET' && event.method !== 'HEAD') return false
  return !/^\/api\/_(?:admin|knit)(?:\/|$|\?)/.test(event.path)
}

/** The API token a request carries, when API tokens are on (`knit.auth.apiTokens.enabled`). */
function requestApiToken(event: H3Event): string | null {
  if (!useKnitConfig().knit.auth.apiTokens.enabled) return null
  return bearerApiToken(event.headers.get('authorization'))
}

const TOKEN_CACHE_MS = 30_000

/**
 * The session of a request that carries an API token. Such a request is authenticated by the
 * token alone: its cookies are ignored, and a token that doesn't work is a 401, never a fall
 * back to the cookie or to an anonymous request.
 *
 * Reads may reuse a looked-up token for half a minute; writes always ask the database, so a
 * revoked token stops writing at once.
 */
async function readTokenSession(event: H3Event, token: string): Promise<AuthSession> {
  const refuse = (statusMessage: string): never => {
    throw createError({ statusCode: 401, statusMessage })
  }
  if (apiTokenRefusedOn(event.path)) refuse('API tokens are not accepted here')
  const key = hashApiToken(token)
  const now = Date.now()
  const cached = sessionMayBeCached(event) ? apiTokenCache.get(key) : undefined
  let resolved = cached && now - cached.at < TOKEN_CACHE_MS && !(cached.resolved.row.expiresAt && cached.resolved.row.expiresAt.getTime() <= now)
    ? cached.resolved
    : undefined
  if (!resolved) {
    const db = useDB() as unknown as Parameters<typeof resolveApiToken>[0]
    resolved = (await resolveApiToken(db, token)) ?? undefined
    if (!resolved) {
      apiTokenCache.delete(key)
      return refuse('Invalid, expired or revoked API token')
    }
    if (apiTokenCache.size >= 5000) apiTokenCache.clear()
    apiTokenCache.set(key, { at: now, resolved })
    await touchApiToken(db, resolved.row).catch(() => undefined)
  }
  const { row, user, access } = resolved
  event.context.authToken = row
  // The same shape a cookie session has, so resources, endpoints and the require* helpers treat
  // a token like any signed-in user. There is no active organization.
  return {
    user,
    access,
    session: {
      id: `api-token:${row.id}`,
      userId: user.id,
      token: '',
      expiresAt: row.expiresAt ?? new Date(now + 86_400_000),
      createdAt: row.createdAt,
      updatedAt: row.lastUsedAt ?? row.createdAt,
      ipAddress: null,
      userAgent: null,
      impersonatedBy: null,
      activeOrganizationId: null,
    },
  } as unknown as AuthSession
}

async function readSession(event: H3Event): Promise<AuthSession | null> {
  // No session cookie, nobody signed in: no lookup.
  if (!hasSessionCookie(event.headers.get('cookie'))) return null
  const { headers, response } = await useServerAuth().api.getSession({
    headers: event.headers,
    ...(sessionMayBeCached(event) ? {} : { query: { disableCookieCache: true } }),
    returnHeaders: true,
  })
  // BetterAuth renews the session cookie and its cache through `Set-Cookie`; pass them on while
  // the response can still take headers.
  if (!event.node.res.headersSent) {
    for (const cookie of headers.getSetCookie()) appendResponseHeader(event, 'set-cookie', cookie)
  }
  return response ?? null
}

/**
 * @internal
 * The organization a session acts in: its active organization and the user's role there, or
 * `null` (organizations off, none active, banned user, or no longer a member).
 */
export async function sessionOrganization(session: AuthSession | null): Promise<ActorOrganization | null> {
  if (!session || session.user.banned || !useKnitConfig().knit.auth.organizations.enabled) return null
  return resolveActorOrganization(useDB(), session.user.id, activeOrganizationIdOf(session))
}

/**
 * The request's active organization and the signed-in user's role in it, or `null`. Cached per
 * request (resolved together with the session).
 * @example
 * ```ts
 * const org = await requestOrganization(event)
 * if (!org) throw createError({ statusCode: 400, statusMessage: 'Choose an organization first' })
 * ```
 * @experimental
 */
export async function requestOrganization(event: H3Event): Promise<ActorOrganization | null> {
  await getAuthSession(event)
  return event.context.authOrganization ?? null
}

/** The signed-in user's effective access; no access when signed out. */
export async function getAuthAccess(event: H3Event): Promise<AuthAccess> {
  return (await getAuthSession(event))?.access ?? NO_ACCESS
}

/** Throws 401 unless a user is signed in. */
export async function requireAuth(event: H3Event): Promise<AuthSession> {
  const session = await getAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  if (session.user.banned) throw createError({ statusCode: 403, statusMessage: 'Account is banned' })
  return session
}

/** Throws 401/403 unless the signed-in user is a superuser (role `admin`). */
export async function requireAdmin(event: H3Event): Promise<AuthSession> {
  const session = await requireAuth(event)
  if (!hasRole(session.user.role, ADMIN_ROLE)) {
    throw createError({ statusCode: 403, statusMessage: 'Admin role required' })
  }
  return session
}

/** Alias of `requireAdmin`. */
export const requireSuperuser = requireAdmin

/** Throws 401/403 unless the user is staff or a superuser. */
export async function requireStaff(event: H3Event): Promise<AuthSession> {
  const session = await requireAuth(event)
  if (!session.access.isStaff) throw createError({ statusCode: 403, statusMessage: 'Staff access required' })
  return session
}

/**
 * Throws 401/403 unless the user may enter the admin: a superuser, or staff with any permission.
 * With `NUXT_KNIT_AUTH_TWO_FACTOR=staff`, also 403 (`KNIT_E1908`) until the user has set up
 * two-factor authentication. The admin guard runs it for every `/api/_admin` request.
 */
export async function requireAdminAccess(event: H3Event): Promise<AuthSession> {
  const session = await requireAuth(event)
  if (!accessCanEnterAdmin(session.access)) {
    throw createError({ statusCode: 403, statusMessage: 'Admin access required' })
  }
  if (needsTwoFactorEnrolment(useKnitConfig().knit.auth.twoFactor, session.user, session.access.isStaff)) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Two-factor authentication is required for staff: set it up at /accounts/security.',
      data: { code: 'KNIT_E1908', enrol: '/accounts/security?enrol=1' },
    })
  }
  return session
}

/**
 * Throws 401/403 unless the signed-in user holds every given permission. Superusers always pass.
 * Model permissions autocomplete (`Knit.Permission`); custom permissions are accepted as strings.
 * @param event The request event.
 * @param perm One permission, or an array that must all be held.
 * @example
 * ```ts
 * // server/api/posts/[id]/publish.post.ts
 * export default defineEventHandler(async (event) => {
 *   await requirePermission(event, 'blog.publish_post')
 *   const id = Number(getRouterParam(event, 'id'))
 *   return useModel(tables.post).update(id, { published: true, publishedAt: new Date() })
 * })
 * ```
 */
export async function requirePermission(event: H3Event, perm: KnitPermissionInput | readonly KnitPermissionInput[]): Promise<AuthSession> {
  const session = await requireAuth(event)
  const perms = typeof perm === 'string' ? [perm] : perm
  if (!accessHasPerms(session.access, perms)) {
    throw createError({ statusCode: 403, statusMessage: `Permission required: ${perms.join(', ')}` })
  }
  return session
}

/** For admin-only endpoints: `requireAdminAccess` plus `requirePermission`. */
export async function requireAdminPermission(event: H3Event, perm: KnitPermissionInput | readonly KnitPermissionInput[]): Promise<AuthSession> {
  await requireAdminAccess(event)
  return requirePermission(event, perm)
}

type PermissionTarget = PermissionSubject | Pick<AuthSession, 'user' | 'access'>

function isSession(target: PermissionTarget): target is Pick<AuthSession, 'user' | 'access'> {
  return 'access' in target && 'user' in target
}

/**
 * True if the user holds the permission. Pass a session (no query; uses `session.access`) or any user row.
 * @example if (await hasPerm(session, 'blog.change_post')) { … }
 */
export async function hasPerm(target: PermissionTarget | null | undefined, perm: KnitPermissionInput): Promise<boolean> {
  if (!target) return false
  if (isSession(target)) return accessHasPerm(target.access, perm)
  return userHasPerm(useDB(), target, perm)
}

/** True only if the user holds every permission. */
export async function hasPerms(target: PermissionTarget | null | undefined, perms: readonly KnitPermissionInput[]): Promise<boolean> {
  if (!target) return false
  if (isSession(target)) return accessHasPerms(target.access, perms)
  return userHasPerms(useDB(), target, perms)
}

declare module 'h3' {
  interface H3EventContext {
    authSession?: AuthSession | null
    /** The session's active organization with the user's role (see `requestOrganization`). */
    authOrganization?: ActorOrganization | null
    /** The API token that authenticated this request, if one did. */
    authToken?: ApiTokenRow | null
  }
}
