/**
 * Framework-agnostic BetterAuth factory, shared by Nitro and the `manage` CLI.
 */
import { betterAuth, type BetterAuthOptions } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin, customSession } from 'better-auth/plugins'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { ADMIN_ROLE, STAFF_ROLE, hasRole } from '../../shared/auth'
import { account, session, user, verification } from '../database/schema'
import { passwordResetEmail, verifyEmailEmail } from './mail/templates'
import { resolveAccess } from './permissions'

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
  /** Receives BetterAuth's log lines (default: BetterAuth's own console logger). */
  log?: (level: 'debug' | 'info' | 'warn' | 'error', message: string, ...args: unknown[]) => void
}

/**
 * @internal
 * Builds the Better Auth instance: email and password sign-in, email verification, rate limiting,
 * the admin plugin, and the user's effective permissions on every session as `access`. The server
 * calls it through `useAuth()`.
 */
export function createAuth<TSchema extends Record<string, unknown>>(options: CreateAuthOptions<TSchema>) {
  const siteName = options.siteName || 'Knit'

  const baseOptions = {
    appName: siteName,
    secret: options.secret,
    baseURL: options.baseURL || undefined,
    basePath: '/api/auth',
    trustedOrigins: options.trustedOrigins,
    ...(options.log ? { logger: { log: options.log } } : {}),
    database: drizzleAdapter(options.db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: options.disableSignUp ?? false,
      requireEmailVerification: options.requireEmailVerification ?? false,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, url }) {
        await passwordResetEmail.send(user.email, { name: user.name, url, siteName })
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: options.requireEmailVerification ?? false,
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user, url }) {
        await verifyEmailEmail.send(user.email, { name: user.name, url, siteName })
      },
    },
    rateLimit: {
      enabled: options.rateLimit ?? true,
      window: 60,
      max: 100,
      customRules: {
        '/request-password-reset': { window: 60, max: 3 },
        '/send-verification-email': { window: 60, max: 3 },
      },
    },
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    plugins: [admin({ defaultRole: 'user', adminRoles: [ADMIN_ROLE] })],
  } satisfies BetterAuthOptions

  return betterAuth({
    ...baseOptions,
    plugins: [
      ...baseOptions.plugins,
      // Exposes the effective permissions on every session as `access` (used by `can()`).
      customSession(async ({ user, session }) => ({
        user,
        session,
        access: await resolveAccess(options.db, user),
      }), baseOptions),
    ],
  })
}

/** The Better Auth instance Knit configures, as returned by `useAuth()` on the server. */
export type KnitAuth = ReturnType<typeof createAuth<Record<string, unknown>>>
/** A signed-in session: `{ user, session, access }`, where `access` holds the user's effective permissions. */
export type AuthSession = KnitAuth['$Infer']['Session']

export { ADMIN_ROLE, STAFF_ROLE, hasRole }
