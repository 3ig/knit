/**
 * Framework-agnostic BetterAuth factory, shared by Nitro and the `manage` CLI.
 */
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin } from 'better-auth/plugins'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { account, session, user, verification } from '../database/schema'

export interface CreateAuthOptions<TSchema extends Record<string, unknown>> {
  db: PgliteDatabase<TSchema>
  secret: string
  baseURL?: string
  trustedOrigins?: string[]
}

export function createAuth<TSchema extends Record<string, unknown>>(options: CreateAuthOptions<TSchema>) {
  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL || undefined,
    basePath: '/api/auth',
    trustedOrigins: options.trustedOrigins,
    database: drizzleAdapter(options.db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    emailAndPassword: { enabled: true },
    plugins: [admin({ defaultRole: 'user', adminRoles: ['admin'] })],
  })
}

export type FrameworkAuth = ReturnType<typeof createAuth<Record<string, unknown>>>
export type AuthSession = FrameworkAuth['$Infer']['Session']

export const ADMIN_ROLE = 'admin'

/** BetterAuth stores multiple roles as a comma-separated string. */
export function hasRole(role: string | null | undefined, wanted: string): boolean {
  return (role ?? '').split(',').map(r => r.trim()).includes(wanted)
}
