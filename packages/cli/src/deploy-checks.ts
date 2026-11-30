/**
 * `manage check --deploy` (Django `check --deploy`): production settings checks.
 * Values come from the app's nuxt.config `runtimeConfig`, overridden by NUXT_* env vars
 * (the same precedence the server uses), with `<app>/.env` loaded.
 */
import { toBool, toOrigin } from '@framework/core/security'
import { configString, configValue, type ProjectConfig } from './platform'

export type Level = 'ok' | 'warn' | 'error'
export type Report = (level: Level, message: string, hint?: string) => void

const MIN_SECRET_LENGTH = 32
const MIN_SECRET_UNIQUE = 5

/** Mail backend settings: the first of these runtimeConfig paths that is set wins. */
const MAIL_BACKEND_PATHS = ['knit.mail.backend', 'knit.email.backend', 'knit.mailer.backend', 'knit.mail.driver', 'knit.email.driver'] as const

export function runDeployChecks(config: ProjectConfig['runtimeConfig'], report: Report): void {
  const secret = process.env.NUXT_BETTER_AUTH_SECRET ?? configString(config, 'betterAuth.secret')
  if (!secret) {
    report('error', 'NUXT_BETTER_AUTH_SECRET is not set', 'Generate one: openssl rand -base64 32')
  }
  else if (secret.length < MIN_SECRET_LENGTH || new Set(secret).size < MIN_SECRET_UNIQUE) {
    report('error', `NUXT_BETTER_AUTH_SECRET is weak (${secret.length} chars)`, `Use at least ${MIN_SECRET_LENGTH} random characters: openssl rand -base64 32`)
  }
  else if (secret.startsWith('framework-insecure')) {
    report('error', 'NUXT_BETTER_AUTH_SECRET is the insecure development secret', 'Generate one: openssl rand -base64 32')
  }
  else {
    report('ok', `NUXT_BETTER_AUTH_SECRET is set (${secret.length} chars)`)
  }

  const url = configString(config, 'betterAuth.url')
  const origin = toOrigin(url)
  if (!url) report('error', 'NUXT_BETTER_AUTH_URL is not set', 'Set the public URL, e.g. https://example.com')
  else if (!origin) report('error', `NUXT_BETTER_AUTH_URL is not a valid URL: ${url}`)
  else if (!origin.startsWith('https://')) report('error', `NUXT_BETTER_AUTH_URL is not HTTPS: ${origin}`, 'Serve the site over HTTPS; cookies and HSTS depend on it.')
  else report('ok', `NUXT_BETTER_AUTH_URL is HTTPS (${origin})`)

  const csp = toBool(configValue(config, 'knit.security.csp'), true)
  const reportOnly = toBool(configValue(config, 'knit.security.cspReportOnly'), false)
  if (!csp) report('error', 'Content-Security-Policy is disabled', 'Unset NUXT_KNIT_SECURITY_CSP (or set it to true).')
  else if (reportOnly) report('warn', 'Content-Security-Policy is report-only', 'Set NUXT_KNIT_SECURITY_CSP_REPORT_ONLY=false once no violations are reported.')
  else report('ok', 'Content-Security-Policy is enforced (per-request nonces)')

  if (!toBool(configValue(config, 'knit.security.csrf'), true)) {
    report('error', 'CSRF protection is disabled', 'Unset NUXT_KNIT_SECURITY_CSRF (or set it to true).')
  }
  else {
    report('ok', 'CSRF protection is on')
  }

  const hsts = Number(configValue(config, 'knit.security.hstsSeconds') ?? 0)
  if (!hsts) report('warn', 'HSTS is disabled (NUXT_KNIT_SECURITY_HSTS_SECONDS=0)', 'Use at least 31536000 once HTTPS works everywhere.')
  else report('ok', `HSTS max-age=${hsts} on HTTPS responses`)

  if (!configString(config, 'knit.security.frameOptions')) {
    report('warn', 'X-Frame-Options is disabled', 'Set NUXT_KNIT_SECURITY_FRAME_OPTIONS=DENY unless the site must be framed.')
  }

  if (origin?.startsWith('https://') && !toBool(configValue(config, 'knit.security.trustProxy'), false)) {
    report('warn', 'NUXT_KNIT_SECURITY_TRUST_PROXY is off', 'Behind a TLS-terminating proxy, set it to true so HTTPS (HSTS, secure cookies) is detected.')
  }

  const setup = configString(config, 'framework.allowSetup', 'dev')
  if (setup === 'always') report('error', 'The setup wizard is enabled in production (NUXT_FRAMEWORK_ALLOW_SETUP=always)', 'Use `dev` (default) or `never`; create admins with `pnpm manage createsuperuser`.')
  else report('ok', `Setup wizard: ${setup} (off in production)`)

  const migrate = configString(config, 'framework.autoMigrate', 'dev')
  if (migrate === 'always') report('warn', 'Migrations are applied at server start (NUXT_FRAMEWORK_AUTO_MIGRATE=always)', 'Fine for a single instance; otherwise run `pnpm manage migrate` during deploy.')
  else report('ok', `Auto-migrate: ${migrate} (run \`pnpm manage migrate\` during deploy)`)

  const mailPath = MAIL_BACKEND_PATHS.find(p => configValue(config, p) !== undefined && configValue(config, p) !== '')
  const mail = mailPath ? configString(config, mailPath) : ''
  if (!mail) report('warn', 'No mail backend configured; emails go to the console', 'Configure an SMTP/API mail backend for password resets and notifications.')
  else if (mail === 'console' || mail === 'memory') report('error', `The mail backend is "${mail}" (${mailPath})`, 'Emails would never reach users. Configure an SMTP/API backend.')
  else report('ok', `Mail backend: ${mail}`)

  const tasks = configString(config, 'knit.tasks.backend', 'immediate')
  if (tasks === 'immediate') report('warn', 'Tasks use the immediate backend (run inline in the request)', 'Set NUXT_KNIT_TASKS_BACKEND=database for retries and background work.')
  else report('ok', `Tasks backend: ${tasks}`)

  const storage = configString(config, 'knit.storage.driver', 'fs')
  if (storage === 's3') {
    const missing = ['endpoint', 'region', 'bucket', 'accessKeyId', 'secretAccessKey']
      .filter(k => !configString(config, `knit.storage.s3.${k}`))
    if (missing.length) report('error', `S3 storage is missing: ${missing.join(', ')}`, 'Set NUXT_KNIT_STORAGE_S3_*.')
    else report('ok', 'File storage: S3')
  }
  else {
    report('ok', 'File storage: local filesystem (back up the uploads directory)')
  }
}
