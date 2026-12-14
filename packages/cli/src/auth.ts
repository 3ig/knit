/** BetterAuth helpers shared by `createsuperuser` and `changepassword`. */
import * as p from '@clack/prompts'
import { createAuth } from '@knit-framework/core/auth'
import type { KnitDatabase } from '@knit-framework/core/db'
import { authTablesExist } from '@knit-framework/core/setup'
import { knitError } from '@knit-framework/core/errors'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MIN_PASSWORD = 8

/** The flags every prompting command accepts: `--no-input`, `--yes`, and the older `--noinput`. */
export const NO_INPUT_ARGS = {
  input: {
    type: 'boolean',
    description: 'Prompt for missing values',
    negativeDescription: 'Never prompt (required without a terminal)',
    default: true,
  },
  yes: { type: 'boolean', alias: 'y', description: 'Same as --no-input', default: false },
} as const

/**
 * True when the command may prompt. `--noinput` is not declared (so `--help` shows one spelling),
 * but citty still parses it.
 */
export function wantsInput(args: { input: boolean, yes: boolean, noinput?: unknown }): boolean {
  return args.input && !args.yes && args.noinput !== true
}

/** Fails with one line instead of prompting when nobody can answer (CI, pipes, agents). */
export function requireTerminal(command: string, instead: string): void {
  if (process.stdin.isTTY) return
  throw knitError('KNIT_E2002', `\`${command}\` needs to ask for input, but there is no terminal. ${instead}`)
}

/** Exits with status 1 when a clack prompt is cancelled (Ctrl+C). */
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
  if (again !== password) throw knitError('KNIT_E1906', 'Passwords didn\'t match.')
  return password
}

export async function assertAuthTables<T extends Record<string, unknown>>(db: KnitDatabase<T>): Promise<void> {
  if (!(await authTablesExist(db))) {
    throw knitError('KNIT_E1209', 'The auth tables do not exist yet. Run `pnpm manage makemigrations && pnpm manage migrate`.')
  }
}

/** A BetterAuth instance for CLI use (no HTTP, no sessions issued). */
export function createCliAuth<T extends Record<string, unknown>>(db: KnitDatabase<T>) {
  return createAuth({
    db,
    // Only used for signing tokens; this process issues none.
    secret: process.env.NUXT_BETTER_AUTH_SECRET || 'manage-cli-ephemeral-secret-not-used-for-sessions',
    // The CLI creates users only through the admin API (createsuperuser), which sign-up settings don't affect.
    disableSignUp: true,
  })
}
