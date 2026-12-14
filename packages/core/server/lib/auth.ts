/**
 * Framework-agnostic BetterAuth factory, shared by Nitro and the `manage` CLI.
 */
import { betterAuth, type BetterAuthOptions } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin, customSession, genericOAuth, organization as organizationPlugin, twoFactor as twoFactorPlugin } from 'better-auth/plugins'
import { passkey as passkeyPlugin } from '@better-auth/passkey'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { ADMIN_ROLE, STAFF_ROLE, hasRole, type AuthAccess } from '../../shared/auth'
import { OIDC_PROVIDER_ID, SOCIAL_PROVIDERS, type SocialProviderId } from '../../shared/sign-in'
import { account, invitation, member, organization, passkey, session, twoFactor, user, verification } from '../database/schema'
import { invitationEmail, invitationEmailLocale, passwordResetEmail, verifyEmailEmail } from './mail/templates'
import { resolveAccess } from './permissions'
import type { RateLimitStore } from './rate-limit'

/** BetterAuth's provider callback routes (social providers and the generic OpenID Connect one). */
const PROVIDER_CALLBACK = /^\/(?:callback|oauth2\/callback)\//

/** Request header the Nitro auth route sets to the client IP (used by rate limiting). */
export const CLIENT_IP_HEADER = 'x-knit-client-ip'

/** @internal Options for `createAuth`, filled from `runtimeConfig` by `useAuth()` and by the CLI. */
export interface CreateAuthOptions<TSchema extends Record<string, unknown>> {
  /** Any pg-core database: PGlite or node-postgres (see `KnitDatabase`). */
  db: PgDatabase<PgQueryResultHKT, TSchema>
  /** Secret that signs session cookies and tokens (`BETTER_AUTH_SECRET`). */
  secret: string
  /** Public origin of the site, used in links sent by email. Default: inferred from the request. */
  baseURL?: string
  /** Extra origins allowed to call the auth API (CSRF protection). */
  trustedOrigins?: string[]
  /** Site name used in emails. Default: `Knit`. */
  siteName?: string
  /** Block sign-in until the email address is verified (BetterAuth `requireEmailVerification`). */
  requireEmailVerification?: boolean
  /** Disable self-service sign-up (admins can still create users). */
  disableSignUp?: boolean
  /** BetterAuth rate limiting. Default: enabled (100 requests per minute, stricter on credential routes). */
  rateLimit?: boolean
  /**
   * Where the sign-in limits are counted. Default: BetterAuth's memory store (one process); the
   * server passes Knit's rate limit store, so with the `database` store every instance shares them.
   */
  rateLimitStore?: () => RateLimitStore
  /** Public site URL (`knit.siteUrl`); with `baseURL`, its host is the passkey relying party. Default: `baseURL`. */
  siteUrl?: string
  /** Built-in social providers with their OAuth client; one without both values is skipped. */
  providers?: Partial<Record<SocialProviderId, { clientId: string, clientSecret: string }>>
  /** One generic OpenID Connect provider (id `oidc`), from its discovery document. */
  oidc?: { discoveryUrl: string, clientId: string, clientSecret?: string, label?: string } | null
  /**
   * `staff`: staff and superusers sign in with their password and an authenticator code, or a
   * passkey. A provider (GitHub, Google, OIDC) sign-in never asks for the code, so it is refused for
   * them. Default: `off` (no such restriction).
   */
  twoFactor?: 'off' | 'optional' | 'staff'
  /**
   * Organizations (`knit.auth.organizations.*`). The plugin is always registered; whether its routes
   * answer is decided by the Nitro auth route. Default: users may create organizations, the creator
   * is `owner`, invitations last 48 hours, 100 members at most.
   */
  organizations?: Partial<OrganizationSettings>
  /**
   * Seconds a session read may be answered from the signed `session_data` cookie and the cached
   * permissions instead of the database (`knit.auth.sessionCache`). `0` asks the database every
   * time. Reads with `disableCookieCache` always ask the database. Default: `0`.
   */
  sessionCache?: number
  /** Receives BetterAuth's log lines (default: BetterAuth's own console logger). */
  log?: (level: 'debug' | 'info' | 'warn' | 'error', message: string, ...args: unknown[]) => void
}

/** @internal Organization options for `createAuth` (`knit.auth.organizations.*` without `enabled`). */
export interface OrganizationSettings {
  /** Every signed-in user may create organizations; otherwise only superusers. */
  allowUserToCreate: boolean
  /**
   * The creator's role in a new organization. Always `owner`: BetterAuth lets only an owner delete
   * the organization, and without one its admins could promote members to owner.
   */
  creatorRole: 'owner'
  /** How long an invitation works, in seconds. */
  invitationExpiresIn: number
  /** The most members an organization may have. */
  membershipLimit: number
}

/** The relying party for passkeys: the site's host and origin, or nothing (BetterAuth then uses `localhost` and the request's origin). */
function passkeyRelyingParty(url: string | undefined): { rpID: string, origin: string } | Record<string, never> {
  if (!url) return {}
  try {
    const parsed = new URL(url)
    return { rpID: parsed.hostname, origin: parsed.origin }
  }
  catch {
    return {}
  }
}

/**
 * BetterAuth's rate limit storage on a Knit store. A store that fails lets the request through,
 * like the rest of Knit's limiter.
 */
function authRateLimitStorage(store: () => RateLimitStore): { consume: (key: string, rule: { window: number, max: number }) => Promise<{ allowed: boolean, retryAfter: number | null }> } {
  return {
    async consume(key, rule) {
      try {
        const { count, resetAt } = await store().hit(`auth|${key}|${rule.window}`, rule.window)
        if (count <= rule.max) return { allowed: true, retryAfter: null }
        return { allowed: false, retryAfter: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)) }
      }
      catch {
        return { allowed: true, retryAfter: null }
      }
    },
  }
}

/**
 * @internal
 * Builds the Better Auth instance: email and password sign-in, email verification, rate limiting,
 * social and OpenID Connect providers, two-factor authentication, passkeys, organizations, the admin plugin, and
 * the user's effective permissions on every session as `access`. The server calls it through
 * `useAuth()`. Every plugin is registered whatever the settings say, so the session's type never
 * depends on them; the Nitro auth route refuses the routes of features that are off.
 */
export function createAuth<TSchema extends Record<string, unknown>>(options: CreateAuthOptions<TSchema>) {
  const siteName = options.siteName || 'Knit'
  const disableSignUp = options.disableSignUp ?? false
  const socialProviders = Object.fromEntries(SOCIAL_PROVIDERS.flatMap((id) => {
    const provider = options.providers?.[id]
    return provider?.clientId && provider.clientSecret
      ? [[id, { clientId: provider.clientId, clientSecret: provider.clientSecret, disableSignUp }]]
      : []
  })) as NonNullable<BetterAuthOptions['socialProviders']>
  const oidc = options.oidc?.discoveryUrl && options.oidc.clientId ? options.oidc : null

  const sessionCache = Math.max(0, options.sessionCache ?? 0)
  // The effective permissions of recently seen users, kept for as long as the cookie cache.
  const accessCache = new Map<string, { key: string, access: AuthAccess, expires: number }>()

  const baseOptions = {
    appName: siteName,
    secret: options.secret,
    baseURL: options.baseURL || undefined,
    basePath: '/api/auth',
    trustedOrigins: options.trustedOrigins,
    ...(options.log ? { logger: { log: options.log } } : {}),
    database: drizzleAdapter(options.db, {
      provider: 'pg',
      schema: { user, session, account, verification, twoFactor, passkey, organization, member, invitation },
    }),
    socialProviders,
    // A provider account joins an existing user with the same email only when the provider says
    // the email is verified; signed-in users may link providers from /accounts/security.
    // A signed-in user linking a provider may use one with another address (a work GitHub account, say).
    account: { accountLinking: { enabled: true, allowDifferentEmails: true } },
    emailAndPassword: {
      enabled: true,
      disableSignUp,
      requireEmailVerification: options.requireEmailVerification ?? false,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, url }) {
        await passwordResetEmail.queue(user.email, { name: user.name, url, siteName })
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: options.requireEmailVerification ?? false,
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user, url }) {
        await verifyEmailEmail.queue(user.email, { name: user.name, url, siteName })
      },
    },
    rateLimit: {
      enabled: options.rateLimit ?? true,
      window: 60,
      max: 100,
      customRules: {
        '/request-password-reset': { window: 60, max: 3 },
        '/send-verification-email': { window: 60, max: 3 },
        // Each invitation sends an email to an address the inviter chose.
        '/organization/invite-member': { window: 60, max: 10 },
      },
      ...(options.rateLimitStore ? { customStorage: authRateLimitStorage(options.rateLimitStore) } : {}),
    },
    // A short-lived signed copy of the session in a cookie, so most reads make no query. A revoked
    // session, a ban or a role change reaches cached reads within `sessionCache` seconds.
    ...(sessionCache > 0 ? { session: { cookieCache: { enabled: true, maxAge: sessionCache } } } : {}),
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    databaseHooks: {
      session: {
        create: {
          // With two-factor required for staff, a provider sign-in (which never asks for the code)
          // creates no session for staff: they sign in with their password and code, or a passkey.
          // The callback then reports `?error=unable_to_create_session`.
          async before(session, context) {
            if (options.twoFactor !== 'staff' || !context?.path || !PROVIDER_CALLBACK.test(context.path)) return
            const found = await context.context.internalAdapter.findUserById(session.userId) as { role?: string | null } | null
            if (hasRole(found?.role ?? null, STAFF_ROLE) || hasRole(found?.role ?? null, ADMIN_ROLE)) return false
          },
        },
      },
    },
    plugins: [
      admin({ defaultRole: 'user', adminRoles: [ADMIN_ROLE] }),
      // Users without a password (provider or passkey sign-in only) may manage two-factor too.
      twoFactorPlugin({ issuer: siteName, allowPasswordless: true }),
      passkeyPlugin({ rpName: siteName, ...passkeyRelyingParty(options.siteUrl || options.baseURL) }),
      organizationPlugin({
        // Superusers may always create organizations; others when the setting allows it.
        allowUserToCreateOrganization: user => (options.organizations?.allowUserToCreate ?? true) || hasRole((user as { role?: string | null }).role ?? null, ADMIN_ROLE),
        creatorRole: 'owner',
        invitationExpiresIn: options.organizations?.invitationExpiresIn ?? 60 * 60 * 48,
        membershipLimit: options.organizations?.membershipLimit ?? 100,
        // A second invitation to the same address replaces the first instead of failing.
        cancelPendingInvitationsOnReInvite: true,
        async sendInvitationEmail({ id, email, role, organization, inviter }, request) {
          const origin = options.baseURL || (request ? new URL(request.url).origin : '')
          await invitationEmail.queue(email, {
            name: email,
            inviter: inviter.user.name || inviter.user.email,
            organization: organization.name,
            role,
            url: `${origin}/accounts/invitations/${encodeURIComponent(id)}`,
            siteName,
            locale: invitationEmailLocale(request?.headers.get('cookie'), request?.headers.get('accept-language')),
          })
        },
      }),
      genericOAuth({
        config: oidc
          ? [{
              providerId: OIDC_PROVIDER_ID,
              name: oidc.label || 'Single sign-on',
              discoveryUrl: oidc.discoveryUrl,
              clientId: oidc.clientId,
              ...(oidc.clientSecret ? { clientSecret: oidc.clientSecret } : {}),
              scopes: ['openid', 'email', 'profile'],
              pkce: true,
              disableSignUp,
            }]
          : [],
      }),
    ],
  } satisfies BetterAuthOptions

  return betterAuth({
    ...baseOptions,
    plugins: [
      ...baseOptions.plugins,
      // Exposes the effective permissions on every session as `access` (used by `can()`).
      customSession(async ({ user, session }, ctx) => {
        const fresh = sessionCache <= 0 || Boolean((ctx as { query?: { disableCookieCache?: unknown } }).query?.disableCookieCache)
        const key = `${user.role ?? ''}|${user.banned ? 1 : 0}`
        const cached = fresh ? undefined : accessCache.get(user.id)
        if (cached && cached.key === key && cached.expires > Date.now()) return { user, session, access: cached.access }
        const access = await resolveAccess(options.db, user)
        if (sessionCache > 0) {
          // Bounded: drop what has expired once the map grows.
          if (accessCache.size >= 5000) {
            const now = Date.now()
            for (const [id, entry] of accessCache) if (entry.expires <= now) accessCache.delete(id)
            if (accessCache.size >= 5000) accessCache.clear()
          }
          accessCache.set(user.id, { key, access, expires: Date.now() + sessionCache * 1000 })
        }
        return { user, session, access }
      }, baseOptions),
    ],
  })
}

/** The Better Auth instance Knit configures, as returned by `useAuth()` on the server. */
export type KnitAuth = ReturnType<typeof createAuth<Record<string, unknown>>>
/** A signed-in session: `{ user, session, access }`, where `access` holds the user's effective permissions. */
export type AuthSession = KnitAuth['$Infer']['Session']

export { ADMIN_ROLE, STAFF_ROLE, hasRole }
export { signUpAllowed, type SignUpSettings } from '../../shared/sign-in'
