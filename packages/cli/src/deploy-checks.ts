/**
 * `manage check --deploy`: production policy checks, on Knit's validated settings (the app's
 * nuxt.config `runtimeConfig`, overridden by NUXT_* variables and `<app>/.env`, the same precedence
 * the server uses). Whether a value is *valid* is the config schema's job
 * (@knit-framework/core/config); this file judges whether a valid value is *right for production*.
 */
import type { ConfigProblem, KnitConfig } from '@knit-framework/core/config'
import { toOrigin } from '@knit-framework/core/security'

import type { Report } from './report'

export type { Level, Report } from './report'

const MIN_SECRET_LENGTH = 32
const MIN_SECRET_UNIQUE = 5

/** Reports the schema's problems: errors stay errors; unknown variables are errors in production. */
export function reportConfigProblems(problems: readonly ConfigProblem[], report: Report, options: { production: boolean }): void {
  for (const problem of problems) {
    report(problem.level === 'error' || options.production ? 'error' : 'warn', problem.message, undefined, problem.code)
  }
}

export function runDeployChecks(config: KnitConfig, report: Report): void {
  const secret = config.betterAuth.secret
  if (!secret) {
    report('error', 'NUXT_BETTER_AUTH_SECRET is not set', 'Generate one: openssl rand -base64 32', 'KNIT_E1003')
  }
  else if (secret.length < MIN_SECRET_LENGTH || new Set(secret).size < MIN_SECRET_UNIQUE) {
    report('error', `NUXT_BETTER_AUTH_SECRET is weak (${secret.length} chars)`, `Use at least ${MIN_SECRET_LENGTH} random characters: openssl rand -base64 32`)
  }
  else if (secret.startsWith('knit-insecure')) {
    report('error', 'NUXT_BETTER_AUTH_SECRET is the insecure development secret', 'Generate one: openssl rand -base64 32')
  }
  else {
    report('ok', `NUXT_BETTER_AUTH_SECRET is set (${secret.length} chars)`)
  }

  const url = config.betterAuth.url
  const origin = toOrigin(url)
  if (!url) report('error', 'NUXT_BETTER_AUTH_URL is not set', 'Set the public URL, e.g. https://example.com')
  else if (!origin?.startsWith('https://')) report('error', `NUXT_BETTER_AUTH_URL is not HTTPS: ${origin ?? url}`, 'Serve the site over HTTPS; cookies and HSTS depend on it.')
  else report('ok', `NUXT_BETTER_AUTH_URL is HTTPS (${origin})`)

  const security = config.knit.security
  if (!security.csp) report('error', 'Content-Security-Policy is disabled', 'Unset NUXT_KNIT_SECURITY_CSP (or set it to true).')
  else if (security.cspReportOnly) report('warn', 'Content-Security-Policy is report-only', 'Set NUXT_KNIT_SECURITY_CSP_REPORT_ONLY=false once no violations are reported.')
  else report('ok', 'Content-Security-Policy is enforced (per-request nonces)')

  if (!security.csrf) report('error', 'CSRF protection is disabled', 'Unset NUXT_KNIT_SECURITY_CSRF (or set it to true).')
  else report('ok', 'CSRF protection is on')

  if (!security.hstsSeconds) report('warn', 'HSTS is disabled (NUXT_KNIT_SECURITY_HSTS_SECONDS=0)', 'Use at least 31536000 once HTTPS works everywhere.')
  else report('ok', `HSTS max-age=${security.hstsSeconds} on HTTPS responses`)

  if (!security.frameOptions) report('warn', 'X-Frame-Options is disabled', 'Set NUXT_KNIT_SECURITY_FRAME_OPTIONS=DENY unless the site must be framed.')

  if (origin?.startsWith('https://') && !security.trustProxy) {
    report('warn', 'NUXT_KNIT_SECURITY_TRUST_PROXY is off', 'Behind a TLS-terminating proxy, set it to true so HTTPS (HSTS, secure cookies) is detected.')
  }

  const twoFactor = config.knit.auth.twoFactor
  if (twoFactor !== 'staff') report('warn', `Staff can use the admin without two-factor authentication (NUXT_KNIT_AUTH_TWO_FACTOR=${twoFactor})`, 'Require two-factor for staff: NUXT_KNIT_AUTH_TWO_FACTOR=staff')
  else report('ok', 'Two-factor authentication is required for staff')

  const setup = config.knit.allowSetup
  if (setup === 'always') report('error', 'The setup wizard is enabled in production (NUXT_KNIT_ALLOW_SETUP=always)', 'Use `dev` (default) or `never`; create admins with `pnpm manage createsuperuser`.')
  else report('ok', `Setup wizard: ${setup} (off in production)`)

  const migrate = config.knit.autoMigrate
  if (migrate === 'always') report('warn', 'Migrations are applied at server start (NUXT_KNIT_AUTO_MIGRATE=always)', 'Fine for a single instance; otherwise run `pnpm manage migrate` during deploy.')
  else report('ok', `Auto-migrate: ${migrate} (run \`pnpm manage migrate\` during deploy)`)

  // Same resolution as `mailSettingsFrom` (core server/lib/mail): an explicit mailer wins,
  // otherwise SMTP when a URL is configured, otherwise the console.
  const mail = config.mail.mailer || (config.mail.url ? 'smtp' : 'console')
  if (mail === 'console' || mail === 'memory') {
    report('error', `Email uses the "${mail}" mailer`, 'Emails would never reach users. Set NUXT_MAIL_URL=smtp://… (or NUXT_MAIL_MAILER).')
  }
  else report('ok', `Email: ${mail}`)

  const tasks = config.knit.tasks.backend
  if (tasks === 'immediate') report('warn', 'Tasks use the immediate backend (run inline in the request)', 'Set NUXT_KNIT_TASKS_BACKEND=database for retries and background work.')
  else report('ok', `Tasks backend: ${tasks}`)

  if (config.knit.storage.driver === 's3') report('ok', 'File storage: S3')
  else report('ok', 'File storage: local filesystem (back up the uploads directory)')

  runDatabaseChecks(config, report)
}

/** A URL that looks like it goes through a transaction pooler (PgBouncer, a provider's pooled endpoint). */
export function looksPooled(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.port === '6543' || /pooler|pgbouncer/i.test(parsed.hostname) || parsed.searchParams.has('pgbouncer')
  }
  catch {
    return false
  }
}

/** The database, and the settings that decide whether more than one instance can run. */
export function runDatabaseChecks(config: KnitConfig, report: Report): void {
  if (!config.databaseUrl) {
    report('warn', 'The embedded database (PGlite) is in use', 'Fine for one instance of a small site; for more, set DATABASE_URL to a Postgres server (docs/postgres.md).')
    return
  }
  report('ok', `Database: Postgres at ${hostOf(config.databaseUrl)} (pool of ${config.knit.database.poolMax} per instance)`)
  if (looksPooled(config.databaseUrl) && !config.databaseDirectUrl) {
    report('warn', 'DATABASE_URL looks like a pooled connection, and DATABASE_DIRECT_URL is not set', 'Migrations (an advisory lock) and the realtime listener need a session of their own: set DATABASE_DIRECT_URL to the direct connection string (docs/postgres.md).')
  }
  const singleInstance = [
    config.knit.realtime.backend === 'memory' ? 'realtime (NUXT_KNIT_REALTIME_BACKEND=memory)' : '',
    config.knit.cache.driver !== 'redis' ? `the cache (NUXT_KNIT_CACHE_DRIVER=${config.knit.cache.driver})` : '',
    config.knit.storage.driver === 'fs' ? 'uploads (NUXT_KNIT_STORAGE_DRIVER=fs)' : '',
  ].filter(Boolean)
  if (singleInstance.length) {
    report('warn', `Per-instance settings with Postgres: ${singleInstance.join(', ')}`, 'Fine for one instance. To run several, use the postgres realtime backend, the redis cache and S3 storage (docs/postgres.md#running-several-instances).')
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  }
  catch {
    return 'an invalid URL'
  }
}

/** What `reportSignUp` needs: the merged `knit.accounts` and what signed-in users can use. */
export interface SignUpFacts {
  /** `knit.accounts.enabled` (default true). */
  enabled: boolean
  /** `knit.accounts.allowSignup` as set (default false). */
  allowSignup: boolean
  /** The app's app.config.ts, relative to the project: where the setting goes. */
  file: string
  /** Resources, endpoints and pages a signed-in user without staff rights can use (e.g. `resource comments (create)`). */
  signedInUses: readonly string[]
}

/** Whether anyone may create an account, and whether that is likely what the site wants. */
export function reportSignUp(facts: SignUpFacts, report: Report): void {
  if (!facts.enabled) {
    report('ok', 'Sign-up is closed (knit.accounts.enabled is false)')
    return
  }
  if (!facts.allowSignup) {
    report('ok', `Sign-up is closed (knit.accounts.allowSignup is false); add users in the admin (Users → Add user)`)
    return
  }
  const turnOff = `set knit: { accounts: { allowSignup: false } } in ${facts.file}`
  if (!facts.signedInUses.length) {
    report('warn', 'Anyone can create an account (knit.accounts.allowSignup is true)', `Signed-in users have nothing to use: no resource, endpoint or page is open to signed-in users without staff rights. Consider allowSignup: false (${turnOff}).`)
    return
  }
  const shown = facts.signedInUses.slice(0, 3).join(', ') + (facts.signedInUses.length > 3 ? `, +${facts.signedInUses.length - 3} more` : '')
  report('warn', 'Anyone can create an account (knit.accounts.allowSignup is true)', `Fine if visitors should sign up (signed-in users can use: ${shown}). Otherwise ${turnOff}.`)
}
