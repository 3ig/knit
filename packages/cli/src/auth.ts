/** BetterAuth helpers shared by `createsuperuser` and `changepassword`. */
import * as p from '@clack/prompts'
import { createAuth } from '@framework/core/auth'
import type { FrameworkDatabase } from '@framework/core/db'
import { authTablesExist } from '@framework/core/setup'
import type { PgliteDatabase } from 'drizzle-orm/pglite'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MIN_PASSWORD = 8

/** Exits cleanly when a clack prompt is cancelled (Ctrl+C). */
export function unwrapPrompt(value: string | symbol, cancelMessage: string): string {
  if (p.isCancel(value) || typeof value === 'symbol') {
    p.cancel(cancelMessage)
    process.exit(1)
  }
  return value
}

/** Prompts for a new password twice. */
export async function promptNewPassword(cancelMessage: string): Promise<string> {
  const password = unwrapPrompt(
    await p.password({
      message: 'Password',
      validate: v => ((v ?? '').length >= MIN_PASSWORD ? undefined : `At least ${MIN_PASSWORD} characters.`),
    }),
    cancelMessage,
  )
  const again = unwrapPrompt(await p.password({ message: 'Password (again)' }), cancelMessage)
  if (again !== password) throw new Error('Passwords didn\'t match.')
  return password
}

export async function assertAuthTables<T extends Record<string, unknown>>(db: FrameworkDatabase<T>): Promise<void> {
  if (!(await authTablesExist(db))) {
    throw new Error('The auth tables do not exist yet. Run `pnpm manage makemigrations && pnpm manage migrate`.')
  }
}

/** A BetterAuth instance for CLI use (no HTTP, no sessions issued). */
export function createCliAuth<T extends Record<string, unknown>>(db: FrameworkDatabase<T>) {
  return createAuth({
    // `createAuth` is typed for PGlite; BetterAuth's drizzle adapter only needs the pg-core API
    // that both backends share.
    db: db as unknown as PgliteDatabase<T>,
    // Only used for signing tokens; this process issues none.
    secret: process.env.NUXT_BETTER_AUTH_SECRET || 'manage-cli-ephemeral-secret-not-used-for-sessions',
  })
}
