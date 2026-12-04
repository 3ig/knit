/**
 * Every setting Knit reads, in one place: its type, default, environment variable, what it does
 * and an example. Used by
 *
 * - `nuxt.config.ts`: the `runtimeConfig` defaults (`runtimeConfigDefaults()`), so Nuxt maps each
 *   `NUXT_*` variable onto its key;
 * - the server: `server/plugins/0.config.ts` validates at startup and stops with every problem
 *   listed; `useKnitConfig()` returns the typed, normalised values;
 * - the CLI: `loadProjectConfig()` validates the same way, `knit check` reports the problems;
 * - the docs: the settings tables in docs/configuration.md and the reference are generated.
 *
 * No Nitro or h3 imports: this file is loaded by the CLI and by nuxt.config.ts.
 */
import { errorDocsUrl } from './error-codes'
import { SOCIAL_PROVIDER_INFO, SOCIAL_PROVIDERS, type SocialProviderId, type TwoFactorMode } from './sign-in'

/** How a value is read and checked. */
export type SettingKind
  = | { type: 'string' }
    | { type: 'boolean' }
    | { type: 'integer', min?: number, max?: number }
  /**
   * One of `choices`. `aliases` map other spellings to a choice; matching ignores case unless
   * `caseSensitive`. `refused` lists values that used to be choices, each with why it no longer is.
   */
    | { type: 'enum', choices: readonly string[], aliases?: Readonly<Record<string, string>>, caseSensitive?: boolean, refused?: Readonly<Record<string, string>> }
  /** `dev` (only under `nuxt dev`), `always` or `never`. */
    | { type: 'toggle' }
  /** An absolute URL whose scheme is one of `protocols` (without the colon). */
    | { type: 'url', protocols: readonly string[] }
  /** Comma- or space-separated values; `item` checks each one. */
    | { type: 'list', item?: 'origin' | 'path' | 'mime' | 'host' }

/** One setting: where it lives, its environment variable, how it is checked, its default and docs. */
export interface SettingSpec {
  /** Where it lives: a `runtimeConfig` path (`knit.tasks.backend`), or `env:NAME` for a plain environment variable. */
  path: string
  /** The environment variable that sets it. */
  env: string
  /** How the value is read and checked. */
  kind: SettingKind
  /** The default; for `''` the description says what an empty value means. */
  default: string | number | boolean
  /** What it does, one or two sentences. */
  description: string
  /** A realistic value, shown in error messages and the docs. */
  example?: string
  /** Docs section. */
  group: SettingGroup
  /** Never printed (passwords, keys). */
  secret?: boolean
  /** Set by Knit itself; not documented or validated. */
  internal?: boolean
}

/** The docs section a setting is listed under. */
export type SettingGroup = 'Database' | 'Site' | 'Logging' | 'Telemetry' | 'Security' | 'Auth' | 'Sign-in' | 'Email' | 'Tasks' | 'Cache' | 'Realtime' | 'Storage'

/** The setting groups, in the order docs/configuration.md lists them. */
export const SETTING_GROUPS: readonly SettingGroup[] = ['Database', 'Site', 'Auth', 'Sign-in', 'Email', 'Security', 'Logging', 'Telemetry', 'Tasks', 'Cache', 'Realtime', 'Storage']

const string = { type: 'string' } as const
const boolean = { type: 'boolean' } as const
const toggle = { type: 'toggle' } as const

/** @internal `knit.tasks.backend` → `NUXT_KNIT_TASKS_BACKEND` (Nuxt's own mapping). */
export function envName(path: string): string {
  return `NUXT_${path.split('.').map(part => part.replace(/([a-z0-9])([A-Z])/g, '$1_$2')).join('_').toUpperCase()}`
}

type SpecInput = Omit<SettingSpec, 'env'> & { env?: string }
const spec = (input: SpecInput): SettingSpec => ({ ...input, env: input.env ?? envName(input.path) })

/** The client id and secret settings of one built-in social provider. */
function providerSettings(id: SocialProviderId): SettingSpec[] {
  const { label } = SOCIAL_PROVIDER_INFO[id]
  return [
    spec({ path: `knit.auth.providers.${id}.clientId`, group: 'Sign-in', kind: string, default: '', description: `${label} OAuth client id. With the secret, adds "Sign in with ${label}"; the callback URL to register is \`<site>/api/auth/callback/${id}\`.`, example: `${id}-client-id` }),
    spec({ path: `knit.auth.providers.${id}.clientSecret`, group: 'Sign-in', kind: string, default: '', secret: true, description: `${label} OAuth client secret.`, example: `${id}-client-secret` }),
  ]
}

/** Every setting, in documentation order within each group. */
export const SETTINGS: readonly SettingSpec[] = [
  // --- Database ---
  spec({ path: 'env:DATABASE_URL', env: 'DATABASE_URL', group: 'Database', kind: { type: 'url', protocols: ['postgres', 'postgresql'] }, default: '', secret: true, description: 'Postgres connection string. Empty: the embedded database (PGlite) in `knit.dataDir`.', example: 'postgres://knit:secret@localhost:5432/knit' }),
  spec({ path: 'env:DATABASE_DIRECT_URL', env: 'DATABASE_DIRECT_URL', group: 'Database', kind: { type: 'url', protocols: ['postgres', 'postgresql'] }, default: '', secret: true, description: 'A direct (not pooled) connection to the same database, used for migrations and the realtime listener, which need a session of their own. Set it when `DATABASE_URL` goes through a transaction pooler (PgBouncer, a provider\'s pooled URL). Empty: `DATABASE_URL`.', example: 'postgres://knit:secret@db.internal:5432/knit' }),
  spec({ path: 'knit.database.poolMax', group: 'Database', kind: { type: 'integer', min: 1 }, default: 10, description: 'Most Postgres connections one server process opens. Instances × this must stay below the database\'s (or pooler\'s) connection limit.', example: '20' }),
  spec({ path: 'knit.database.idleTimeout', group: 'Database', kind: { type: 'integer', min: 0 }, default: 10, description: 'Seconds an unused Postgres connection stays open; 0 keeps it.', example: '30' }),
  spec({ path: 'knit.database.statementTimeout', group: 'Database', kind: { type: 'integer', min: 0 }, default: 0, description: 'Cancel a query that runs longer than this many milliseconds; 0 means no limit.', example: '15000' }),
  spec({ path: 'knit.database.ssl', group: 'Database', kind: { type: 'enum', choices: ['', 'require', 'no-verify'] }, default: '', description: 'TLS to Postgres: `require` (encrypted, certificate verified), `no-verify` (encrypted, any certificate: some managed providers need it), or empty (as the URL\'s `sslmode` says).', example: 'require' }),
  spec({ path: 'knit.dataDir', group: 'Database', kind: string, default: '', description: 'Where the embedded database (PGlite) keeps its files; relative paths resolve against the app folder. Empty: `.data/pglite`. `memory://` keeps it in memory (tests).', example: '/data/pglite' }),
  spec({ path: 'knit.migrationsDir', group: 'Database', kind: string, default: '', description: 'Read migrations from this folder instead of the copy bundled into the build; relative paths resolve against the app folder.', example: 'server/database/migrations' }),
  spec({ path: 'knit.autoMigrate', group: 'Database', kind: toggle, default: 'dev', description: 'Apply pending migrations at startup: `dev` (only under `nuxt dev`), `always` or `never`.', example: 'always' }),
  spec({ path: 'knit.allowSetup', group: 'Database', kind: toggle, default: 'dev', description: 'Allow the first-admin setup page at /admin/setup while no admin exists: `dev`, `always` or `never`.', example: 'never' }),
  spec({ path: 'knit.history.keepDays', group: 'Database', kind: { type: 'integer', min: 0 }, default: 0, description: 'Days to keep model change history (`knit_history`, for models with `history` in their meta); a daily task deletes older entries. 0 keeps it forever.', example: '365' }),
  spec({ path: 'knit.rootDir', group: 'Database', kind: string, default: '', internal: true, description: 'The app folder at build time (set by Knit under `nuxt dev`).' }),
  spec({ path: 'knit.devToken', group: 'Database', kind: string, default: '', internal: true, secret: true, description: 'Token for the dev bridge (set by Knit under `nuxt dev`).' }),
  spec({ path: 'knit.devToolsToken', group: 'Database', kind: string, default: '', internal: true, secret: true, description: 'Token in the Knit DevTools page\'s cookie (set by Knit under `nuxt dev`); not valid as the dev bridge token.' }),

  // --- Site ---
  spec({ path: 'knit.siteUrl', group: 'Site', kind: { type: 'url', protocols: ['http', 'https'] }, default: '', description: 'Public base URL for sitemaps and feeds. Empty: `NUXT_BETTER_AUTH_URL`, then the request.', example: 'https://example.com' }),
  spec({ path: 'knit.dev.allowedHosts', group: 'Site', kind: { type: 'list', item: 'host' }, default: '', description: 'Development only: more host names the Knit DevTools page works under, comma-separated (a tunnel, a dev container, a name on your network); a leading dot also covers subdomains. Empty: only `localhost`, `*.localhost`, `127.0.0.1` and `[::1]`, from this machine. A listed host gets the page from any address, so list only names you control.', example: 'myapp.test,.tunnel.example.dev' }),

  // --- Auth ---
  spec({ path: 'betterAuth.secret', group: 'Auth', kind: string, default: '', secret: true, description: 'Signs sessions and tokens. Required in production: at least 32 random characters (`openssl rand -base64 32`).', example: '$(openssl rand -base64 32)' }),
  spec({ path: 'betterAuth.url', group: 'Auth', kind: { type: 'url', protocols: ['http', 'https'] }, default: '', description: 'The app\'s public URL, used in auth emails and to check request origins. Empty: taken from each request (fine in development).', example: 'https://example.com' }),
  spec({ path: 'betterAuth.appName', group: 'Auth', kind: string, default: 'Knit', description: 'Site name in auth emails.', example: 'Acme' }),
  spec({ path: 'betterAuth.requireEmailVerification', group: 'Auth', kind: boolean, default: false, description: 'Block sign-in until the email address is verified.', example: 'true' }),
  spec({ path: 'betterAuth.rateLimit', group: 'Auth', kind: boolean, default: true, description: 'Rate-limit sign-in, sign-up and password-reset requests.', example: 'false' }),
  spec({ path: 'betterAuth.trustProxy', group: 'Auth', kind: boolean, default: false, description: 'Read the client IP for rate limiting from `X-Forwarded-For` (only behind a proxy you control).', example: 'true' }),

  // --- Sign-in ---
  ...SOCIAL_PROVIDERS.flatMap(id => providerSettings(id)),
  spec({ path: 'knit.auth.oidc.discoveryUrl', group: 'Sign-in', kind: { type: 'url', protocols: ['http', 'https'] }, default: '', description: 'OpenID Connect discovery document of a generic sign-in provider (Keycloak, Authentik, Okta, Entra ID, …). Turns on the `oidc` provider together with the client id; its callback URL is `<site>/api/auth/callback/oidc`.', example: 'https://id.example.com/realms/acme/.well-known/openid-configuration' }),
  spec({ path: 'knit.auth.oidc.clientId', group: 'Sign-in', kind: string, default: '', description: 'Client id registered at the OpenID Connect provider.', example: 'knit-web' }),
  spec({ path: 'knit.auth.oidc.clientSecret', group: 'Sign-in', kind: string, default: '', secret: true, description: 'Client secret registered at the OpenID Connect provider (empty for a public client).', example: 'oidc-client-secret' }),
  spec({ path: 'knit.auth.oidc.label', group: 'Sign-in', kind: string, default: 'Single sign-on', description: 'Label of the OpenID Connect sign-in button.', example: 'Acme SSO' }),
  spec({ path: 'knit.auth.twoFactor', group: 'Sign-in', kind: { type: 'enum', choices: ['off', 'optional', 'staff'] }, default: 'optional', description: 'Two-factor authentication (authenticator app codes and backup codes): `off`, `optional` (users may turn it on), or `staff` (staff and superusers must enrol before they can use the admin).', example: 'staff' }),
  spec({ path: 'knit.auth.passkeys', group: 'Sign-in', kind: boolean, default: true, description: 'Let users register passkeys (WebAuthn) and sign in with them. The relying party is the host of `NUXT_KNIT_SITE_URL` or `NUXT_BETTER_AUTH_URL` (the request\'s host in development).', example: 'false' }),
  spec({ path: 'knit.auth.sessionCache', group: 'Sign-in', kind: { type: 'integer', min: 0, max: 300 }, default: 60, description: 'Seconds a session read may be answered from a signed cookie and cached permissions instead of the database. Pages and `GET` requests use it; writes and the admin API always ask the database. A ban, a revoked session or changed permissions reach cached reads within this time. `0` asks the database every time.', example: '0' }),
  spec({ path: 'knit.auth.organizations.enabled', group: 'Sign-in', kind: boolean, default: false, description: 'Organizations: users create organizations, invite members by email and switch the active one; policies can scope rows to it (docs/organizations.md). Off: the `/api/auth/organization/*` routes answer 404 and the pages are hidden.', example: 'true' }),
  spec({ path: 'knit.auth.organizations.allowUserToCreate', group: 'Sign-in', kind: boolean, default: true, description: 'Let every signed-in user create organizations. Off: only superusers can (from the admin or the server).', example: 'false' }),
  spec({ path: 'knit.auth.organizations.creatorRole', group: 'Sign-in', kind: { type: 'enum', choices: ['owner'], refused: { admin: 'must be owner: with `admin` the creator could not delete the organization, and its admins could make members owners' } }, default: 'owner', description: 'The role the creator of an organization gets. Only `owner` is accepted; the setting remains so that existing env files keep working.', example: 'owner' }),
  spec({ path: 'knit.auth.organizations.invitationExpiresIn', group: 'Sign-in', kind: { type: 'integer', min: 60 }, default: 172800, description: 'How long an invitation link works, in seconds.', example: '604800' }),
  spec({ path: 'knit.auth.organizations.membershipLimit', group: 'Sign-in', kind: { type: 'integer', min: 1 }, default: 100, description: 'The most members one organization may have.', example: '500' }),
  spec({ path: 'knit.auth.apiTokens.enabled', group: 'Sign-in', kind: boolean, default: false, description: 'API tokens: users create tokens that scripts, apps and other servers send as `Authorization: Bearer …` to call resources and endpoints as them (docs/api-tokens.md). Off: a token is not accepted anywhere.', example: 'true' }),
  spec({ path: 'knit.auth.apiTokens.create', group: 'Sign-in', kind: { type: 'enum', choices: ['authenticated', 'staff'] }, default: 'authenticated', description: 'Who may create tokens for themselves on the account page: every signed-in user (`authenticated`) or only `staff`. Superusers and `pnpm manage createtoken` can always create one.', example: 'staff' }),
  spec({ path: 'knit.auth.apiTokens.maxLifetime', group: 'Sign-in', kind: { type: 'integer', min: 0 }, default: 0, description: 'The longest a token may live, in days; a token created without an expiry gets this one. 0: tokens may live until revoked.', example: '90' }),

  // --- Email ---
  spec({ path: 'mail.mailer', group: 'Email', kind: { type: 'enum', choices: ['console', 'smtp', 'memory', ''] }, default: '', description: 'How mail is sent: `console` (printed), `smtp` or `memory` (kept for tests). Empty: `smtp` when `NUXT_MAIL_URL` is set, else `console`.', example: 'smtp' }),
  spec({ path: 'mail.url', group: 'Email', kind: { type: 'url', protocols: ['smtp', 'smtps'] }, default: '', secret: true, description: 'SMTP connection URL.', example: 'smtp://user:password@smtp.example.com:587' }),
  spec({ path: 'mail.from', group: 'Email', kind: string, default: 'Knit <webmaster@localhost>', description: 'Default sender.', example: 'Acme <hello@example.com>' }),

  // --- Security ---
  spec({ path: 'knit.security.csrf', group: 'Security', kind: boolean, default: true, description: 'Reject cross-site, cookie-authenticated POST, PUT, PATCH and DELETE requests to /api/** and to `defineEndpoint()` routes outside it.', example: 'true' }),
  spec({ path: 'knit.security.trustedOrigins', group: 'Security', kind: { type: 'list', item: 'origin' }, default: '', description: 'More origins allowed to send state-changing requests, comma-separated.', example: 'https://app.example.com,https://admin.example.com' }),
  spec({ path: 'knit.security.csrfExempt', group: 'Security', kind: { type: 'list', item: 'path' }, default: '', description: 'Path prefixes the CSRF check skips (webhooks), comma-separated.', example: '/api/webhooks/' }),
  spec({ path: 'knit.security.csp', group: 'Security', kind: boolean, default: true, description: 'Send a Content-Security-Policy with per-request nonces. In development with Nuxt DevTools on, it also allows what DevTools loads from other hosts (Iconify icons, module favicons, the Icônes tab); production is unaffected.', example: 'true' }),
  spec({ path: 'knit.security.cspReportOnly', group: 'Security', kind: boolean, default: false, description: 'Send `Content-Security-Policy-Report-Only` instead of enforcing.', example: 'true' }),
  spec({ path: 'knit.security.cspExtra', group: 'Security', kind: string, default: '', description: 'Extra CSP sources merged into the defaults.', example: 'img-src https://cdn.example.com; connect-src https://api.example.com' }),
  spec({ path: 'knit.security.frameOptions', group: 'Security', kind: { type: 'enum', choices: ['DENY', 'SAMEORIGIN', ''] }, default: 'DENY', description: '`X-Frame-Options`: `DENY`, `SAMEORIGIN` or empty (not sent). Development uses `SAMEORIGIN` so Nuxt DevTools can frame the app.', example: 'SAMEORIGIN' }),
  spec({ path: 'knit.security.referrerPolicy', group: 'Security', kind: { type: 'enum', choices: ['no-referrer', 'no-referrer-when-downgrade', 'origin', 'origin-when-cross-origin', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin', 'unsafe-url', ''] }, default: 'same-origin', description: '`Referrer-Policy`; empty: not sent.', example: 'strict-origin-when-cross-origin' }),
  spec({ path: 'knit.security.crossOriginOpenerPolicy', group: 'Security', kind: { type: 'enum', choices: ['same-origin', 'same-origin-allow-popups', 'noopener-allow-popups', 'unsafe-none', ''] }, default: 'same-origin', description: '`Cross-Origin-Opener-Policy`; empty: not sent.', example: 'same-origin-allow-popups' }),
  spec({ path: 'knit.security.hstsSeconds', group: 'Security', kind: { type: 'integer', min: 0 }, default: 31536000, description: '`Strict-Transport-Security` max-age for HTTPS responses in production; 0 turns it off.', example: '63072000' }),
  spec({ path: 'knit.security.hstsIncludeSubdomains', group: 'Security', kind: boolean, default: true, description: 'Add `includeSubDomains` to HSTS.', example: 'false' }),
  spec({ path: 'knit.security.hstsPreload', group: 'Security', kind: boolean, default: false, description: 'Add `preload` to HSTS.', example: 'true' }),
  spec({ path: 'knit.security.trustProxy', group: 'Security', kind: boolean, default: false, description: 'Trust `X-Forwarded-Proto` and `X-Forwarded-Host` from a reverse proxy.', example: 'true' }),
  spec({ path: 'knit.security.maxBodySize', group: 'Security', kind: { type: 'integer', min: 0 }, default: 1024 * 1024, description: 'Largest request body, in bytes, for every route except uploads (`NUXT_KNIT_STORAGE_MAX_SIZE` sets theirs); bigger bodies get 413, chunked ones included. 0 turns the limit off.', example: '5242880' }),
  spec({ path: 'knit.security.maxBodySizeExempt', group: 'Security', kind: { type: 'list', item: 'path' }, default: '', description: 'Path prefixes the body size limit skips (your own upload or import endpoints, which must then limit what they read), comma-separated.', example: '/api/imports/' }),
  spec({ path: 'knit.rateLimit.enabled', group: 'Security', kind: boolean, default: true, description: 'Rate limit resources, endpoints and uploads. Off: only the sign-in limits (`NUXT_BETTER_AUTH_RATE_LIMIT`) remain.', example: 'false' }),
  spec({ path: 'knit.rateLimit.store', group: 'Security', kind: { type: 'enum', choices: ['database', 'memory'] }, default: 'database', description: 'Where counts are kept: `database` (the `knit_rate_limit` table, shared by every instance) or `memory` (one process).', example: 'memory' }),
  spec({ path: 'knit.rateLimit.writes', group: 'Security', kind: { type: 'integer', min: 0 }, default: 120, description: 'Writes to resources and endpoints one caller may make per minute, unless the route sets its own `rateLimit`; 0 is no limit.', example: '600' }),
  spec({ path: 'knit.rateLimit.uploads', group: 'Security', kind: { type: 'integer', min: 0 }, default: 30, description: 'Upload requests one caller may make per minute; 0 is no limit.', example: '100' }),
  spec({ path: 'knit.rateLimit.reads', group: 'Security', kind: { type: 'integer', min: 0 }, default: 0, description: 'Reads from resources and endpoints one caller may make per minute, unless the route sets its own `rateLimit`; 0 (the default) is no limit.', example: '600' }),

  // --- Logging ---
  spec({ path: 'knit.log.level', group: 'Logging', kind: { type: 'enum', choices: ['trace', 'debug', 'info', 'warn', 'error', 'fatal', ''] }, default: '', description: 'Lowest level logged. Empty: `debug` in development, `info` in production.', example: 'warn' }),
  spec({ path: 'knit.log.format', group: 'Logging', kind: { type: 'enum', choices: ['pretty', 'json', ''] }, default: '', description: 'Output format. Empty: `pretty` in development, `json` in production.', example: 'json' }),
  spec({ path: 'knit.log.requests', group: 'Logging', kind: boolean, default: true, description: 'Log one line per request.', example: 'false' }),
  spec({ path: 'knit.log.redact', group: 'Logging', kind: { type: 'list' }, default: '', description: 'More field paths to redact from logs, comma-separated.', example: 'body.cardNumber,headers.x-api-key' }),

  // --- Telemetry ---
  spec({ path: 'knit.telemetry.enabled', group: 'Telemetry', kind: boolean, default: false, description: 'Send OpenTelemetry traces for requests, queries, tasks, realtime, mail and cache. Needs the OpenTelemetry packages installed; the exporter is configured with the standard `OTEL_*` variables (docs/observability.md).', example: 'true' }),
  spec({ path: 'knit.telemetry.serviceName', group: 'Telemetry', kind: string, default: 'knit', description: 'The service name on every span, unless `OTEL_SERVICE_NAME` is set.', example: 'acme-web' }),

  // --- Tasks ---
  spec({ path: 'knit.tasks.backend', group: 'Tasks', kind: { type: 'enum', choices: ['immediate', 'database'] }, default: 'immediate', description: '`immediate` runs a task in-process when it is enqueued; `database` queues it in `knit_task` for a worker (retries, schedules across processes).', example: 'database' }),
  spec({ path: 'knit.tasks.serverWorker', group: 'Tasks', kind: toggle, default: 'always', description: 'Let the web server process the database queue itself: `dev`, `always` or `never` (run `pnpm manage worker` separately).', example: 'never' }),
  spec({ path: 'knit.tasks.pollInterval', group: 'Tasks', kind: { type: 'integer', min: 50 }, default: 1000, description: 'How often the worker checks the queue, in milliseconds.', example: '500' }),
  spec({ path: 'knit.tasks.maxAttempts', group: 'Tasks', kind: { type: 'integer', min: 1 }, default: 3, description: 'Default attempts per task (1 means no retries).', example: '5' }),
  spec({ path: 'knit.tasks.staleAfter', group: 'Tasks', kind: { type: 'integer', min: 60 }, default: 3600, description: 'Only for tasks claimed before 0.7.1 (without a lease): one running longer than this many seconds is treated as interrupted and released by the next periodic check. Newer tasks hold a lease that their worker renews, and are released soon after it lapses.', example: '7200' }),
  spec({ path: 'knit.tasks.retryDelay', group: 'Tasks', kind: { type: 'integer', min: 0 }, default: 10, description: 'Base delay before a retry, in seconds; doubles with each attempt.', example: '30' }),

  // --- Cache ---
  spec({ path: 'knit.cache.driver', group: 'Cache', kind: { type: 'enum', choices: ['memory', 'fs', 'redis'] }, default: 'memory', description: 'Where `cached()` and `useCache()` store values: `memory` (one process), `fs` or `redis` (shared).', example: 'redis' }),
  spec({ path: 'knit.cache.base', group: 'Cache', kind: string, default: '', description: 'Folder for the `fs` driver. Empty: `.data/cache` in the app folder.', example: '/data/cache' }),
  spec({ path: 'knit.cache.url', group: 'Cache', kind: { type: 'url', protocols: ['redis', 'rediss'] }, default: '', secret: true, description: 'Redis URL for the `redis` driver.', example: 'redis://localhost:6379/0' }),
  spec({ path: 'knit.cache.ttl', group: 'Cache', kind: { type: 'integer', min: 0 }, default: 300, description: 'Default lifetime of a cached value, in seconds; 0 keeps it until it is deleted.', example: '60' }),
  spec({ path: 'knit.cache.maxEntries', group: 'Cache', kind: { type: 'integer', min: 1 }, default: 10_000, description: 'Most entries the `memory` driver keeps; past it, the least recently used entry is dropped.', example: '50000' }),

  // --- Realtime ---
  spec({ path: 'knit.realtime.backend', group: 'Realtime', kind: { type: 'enum', choices: ['memory', 'postgres'], aliases: { postgresql: 'postgres', pg: 'postgres' } }, default: 'memory', description: '`memory` delivers within one process; `postgres` uses LISTEN/NOTIFY on `DATABASE_URL` so every instance gets every message.', example: 'postgres' }),
  spec({ path: 'knit.realtime.heartbeat', group: 'Realtime', kind: { type: 'integer', min: 1 }, default: 25, description: 'Seconds between heartbeats on open SSE and WebSocket connections.', example: '15' }),
  spec({ path: 'knit.realtime.history', group: 'Realtime', kind: { type: 'integer', min: 0 }, default: 200, description: 'Recent messages kept per process for SSE `Last-Event-ID` replay.', example: '500' }),
  spec({ path: 'knit.realtime.maxPayload', group: 'Realtime', kind: { type: 'integer', min: 256 }, default: 65536, description: 'Largest serialized message, in bytes.', example: '131072' }),
  spec({ path: 'knit.realtime.maxChannels', group: 'Realtime', kind: { type: 'integer', min: 1 }, default: 20, description: 'Channels one connection may subscribe to.', example: '50' }),

  // --- Storage ---
  spec({ path: 'knit.storage.driver', group: 'Storage', kind: { type: 'enum', choices: ['fs', 's3'] }, default: 'fs', description: 'Where uploads are stored: `fs` (a folder) or `s3` (any S3-compatible service).', example: 's3' }),
  spec({ path: 'knit.storage.dir', group: 'Storage', kind: string, default: '', description: 'Folder for the `fs` driver. Empty: `.data/uploads` in the app folder.', example: '/data/uploads' }),
  spec({ path: 'knit.storage.maxSize', group: 'Storage', kind: { type: 'integer', min: 1 }, default: 10 * 1024 * 1024, description: 'Largest upload, in bytes.', example: '52428800' }),
  spec({ path: 'knit.storage.allowedTypes', group: 'Storage', kind: { type: 'list', item: 'mime' }, default: 'image/png,image/jpeg,image/gif,image/webp,image/avif,application/pdf,text/plain,text/csv,application/zip', description: 'MIME types accepted for upload, comma-separated; `type/*` wildcards work.', example: 'image/*,application/pdf' }),
  spec({ path: 'knit.storage.s3.endpoint', group: 'Storage', kind: { type: 'url', protocols: ['http', 'https'] }, default: '', description: 'S3 endpoint.', example: 'https://s3.eu-central-1.amazonaws.com' }),
  spec({ path: 'knit.storage.s3.region', group: 'Storage', kind: string, default: '', description: 'S3 region (`auto` for Cloudflare R2).', example: 'eu-central-1' }),
  spec({ path: 'knit.storage.s3.bucket', group: 'Storage', kind: string, default: '', description: 'S3 bucket.', example: 'acme-uploads' }),
  spec({ path: 'knit.storage.s3.accessKeyId', group: 'Storage', kind: string, default: '', secret: true, description: 'S3 access key id.', example: 'AKIAIOSFODNN7EXAMPLE' }),
  spec({ path: 'knit.storage.s3.secretAccessKey', group: 'Storage', kind: string, default: '', secret: true, description: 'S3 secret access key.', example: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' }),
]

/** @internal The settings, by `path`. */
export const SETTINGS_BY_PATH: ReadonlyMap<string, SettingSpec> = new Map(SETTINGS.map(s => [s.path, s]))

/** @internal The prefixes whose unknown variables are reported (Nuxt drops them without a word). */
export const ENV_PREFIXES = ['NUXT_KNIT_', 'NUXT_BETTER_AUTH_', 'NUXT_MAIL_'] as const

// --- Defaults for nuxt.config.ts ---------------------------------------------------------------

type Toggle = 'dev' | 'always' | 'never'

/** @internal The `runtimeConfig` Knit declares, filled with defaults. Each key maps to its `NUXT_*` variable. */
export function runtimeConfigDefaults() {
  const value = <T>(path: string): T => SETTINGS_BY_PATH.get(path)!.default as T
  const knit = (key: string) => value(`knit.${key}`)
  return {
    knit: {
      dataDir: knit('dataDir') as string,
      rootDir: knit('rootDir') as string,
      devToken: knit('devToken') as string,
      devToolsToken: knit('devToolsToken') as string,
      dev: {
        allowedHosts: knit('dev.allowedHosts') as string,
      },
      migrationsDir: knit('migrationsDir') as string,
      database: {
        poolMax: knit('database.poolMax') as number,
        idleTimeout: knit('database.idleTimeout') as number,
        statementTimeout: knit('database.statementTimeout') as number,
        ssl: knit('database.ssl') as string,
      },
      autoMigrate: knit('autoMigrate') as string,
      allowSetup: knit('allowSetup') as string,
      history: {
        keepDays: knit('history.keepDays') as number,
      },
      log: {
        level: knit('log.level') as string,
        format: knit('log.format') as string,
        requests: knit('log.requests') as boolean,
        redact: knit('log.redact') as string,
      },
      siteUrl: knit('siteUrl') as string,
      auth: {
        providers: Object.fromEntries(SOCIAL_PROVIDERS.map(id => [id, {
          clientId: knit(`auth.providers.${id}.clientId`) as string,
          clientSecret: knit(`auth.providers.${id}.clientSecret`) as string,
        }])) as Record<SocialProviderId, { clientId: string, clientSecret: string }>,
        oidc: {
          discoveryUrl: knit('auth.oidc.discoveryUrl') as string,
          clientId: knit('auth.oidc.clientId') as string,
          clientSecret: knit('auth.oidc.clientSecret') as string,
          label: knit('auth.oidc.label') as string,
        },
        twoFactor: knit('auth.twoFactor') as string,
        passkeys: knit('auth.passkeys') as boolean,
        sessionCache: knit('auth.sessionCache') as number,
        organizations: {
          enabled: knit('auth.organizations.enabled') as boolean,
          allowUserToCreate: knit('auth.organizations.allowUserToCreate') as boolean,
          creatorRole: knit('auth.organizations.creatorRole') as string,
          invitationExpiresIn: knit('auth.organizations.invitationExpiresIn') as number,
          membershipLimit: knit('auth.organizations.membershipLimit') as number,
        },
        apiTokens: {
          enabled: knit('auth.apiTokens.enabled') as boolean,
          create: knit('auth.apiTokens.create') as string,
          maxLifetime: knit('auth.apiTokens.maxLifetime') as number,
        },
      },
      rateLimit: {
        enabled: knit('rateLimit.enabled') as boolean,
        store: knit('rateLimit.store') as string,
        writes: knit('rateLimit.writes') as number,
        uploads: knit('rateLimit.uploads') as number,
        reads: knit('rateLimit.reads') as number,
      },
      telemetry: {
        enabled: knit('telemetry.enabled') as boolean,
        serviceName: knit('telemetry.serviceName') as string,
      },
      security: {
        csrf: knit('security.csrf') as boolean,
        trustedOrigins: knit('security.trustedOrigins') as string,
        csrfExempt: knit('security.csrfExempt') as string,
        csp: knit('security.csp') as boolean,
        cspReportOnly: knit('security.cspReportOnly') as boolean,
        cspExtra: knit('security.cspExtra') as string,
        frameOptions: knit('security.frameOptions') as string,
        referrerPolicy: knit('security.referrerPolicy') as string,
        crossOriginOpenerPolicy: knit('security.crossOriginOpenerPolicy') as string,
        hstsSeconds: knit('security.hstsSeconds') as number,
        hstsIncludeSubdomains: knit('security.hstsIncludeSubdomains') as boolean,
        hstsPreload: knit('security.hstsPreload') as boolean,
        trustProxy: knit('security.trustProxy') as boolean,
        maxBodySize: knit('security.maxBodySize') as number,
        maxBodySizeExempt: knit('security.maxBodySizeExempt') as string,
      },
      tasks: {
        backend: knit('tasks.backend') as string,
        serverWorker: knit('tasks.serverWorker') as string,
        pollInterval: knit('tasks.pollInterval') as number,
        maxAttempts: knit('tasks.maxAttempts') as number,
        retryDelay: knit('tasks.retryDelay') as number,
        staleAfter: knit('tasks.staleAfter') as number,
      },
      cache: {
        driver: knit('cache.driver') as string,
        base: knit('cache.base') as string,
        url: knit('cache.url') as string,
        ttl: knit('cache.ttl') as number,
        maxEntries: knit('cache.maxEntries') as number,
      },
      realtime: {
        backend: knit('realtime.backend') as string,
        heartbeat: knit('realtime.heartbeat') as number,
        history: knit('realtime.history') as number,
        maxPayload: knit('realtime.maxPayload') as number,
        maxChannels: knit('realtime.maxChannels') as number,
      },
      storage: {
        driver: knit('storage.driver') as string,
        dir: knit('storage.dir') as string,
        maxSize: knit('storage.maxSize') as number,
        allowedTypes: knit('storage.allowedTypes') as string,
        s3: {
          endpoint: knit('storage.s3.endpoint') as string,
          region: knit('storage.s3.region') as string,
          bucket: knit('storage.s3.bucket') as string,
          accessKeyId: knit('storage.s3.accessKeyId') as string,
          secretAccessKey: knit('storage.s3.secretAccessKey') as string,
        },
      },
    },
    betterAuth: {
      secret: value<string>('betterAuth.secret'),
      url: value<string>('betterAuth.url'),
      appName: value<string>('betterAuth.appName'),
      requireEmailVerification: value<boolean>('betterAuth.requireEmailVerification'),
      rateLimit: value<boolean>('betterAuth.rateLimit'),
      trustProxy: value<boolean>('betterAuth.trustProxy'),
    },
    mail: {
      mailer: value<string>('mail.mailer'),
      url: value<string>('mail.url'),
      from: value<string>('mail.from'),
    },
  }
}

// --- Validated values -------------------------------------------------------------------------

/** Every setting, checked and normalised: booleans are booleans, lists are arrays, enums are their choice. */
export interface KnitConfig {
  /** `DATABASE_URL`: the Postgres connection URL; empty means PGlite. */
  databaseUrl: string
  /** `DATABASE_DIRECT_URL`: a direct (not pooled) connection for migrations and the realtime listener; empty means `databaseUrl`. */
  databaseDirectUrl: string
  /** Knit's own settings (`NUXT_KNIT_*`): database, logging, security, tasks, cache, realtime, storage. */
  knit: {
    database: { poolMax: number, idleTimeout: number, statementTimeout: number, ssl: '' | 'require' | 'no-verify' }
    dataDir: string
    rootDir: string
    devToken: string
    /** The token in the Knit DevTools page's cookie (dev only). */
    devToolsToken: string
    /** Development server settings (`knit.dev.*`). */
    dev: { allowedHosts: string[] }
    migrationsDir: string
    autoMigrate: Toggle
    allowSetup: Toggle
    /** Model change history. */
    history: { keepDays: number }
    log: { level: '' | 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal', format: '' | 'pretty' | 'json', requests: boolean, redact: string[] }
    siteUrl: string
    /** Sign-in options: social providers, the generic OpenID Connect provider, two-factor, passkeys and organizations. */
    auth: {
      providers: Record<SocialProviderId, { clientId: string, clientSecret: string }>
      oidc: { discoveryUrl: string, clientId: string, clientSecret: string, label: string }
      twoFactor: TwoFactorMode
      passkeys: boolean
      /** Seconds a session read may be served from the cookie cache; `0` is off. */
      sessionCache: number
      /** Organizations (`knit.auth.organizations.*`). */
      organizations: { enabled: boolean, allowUserToCreate: boolean, creatorRole: 'owner', invitationExpiresIn: number, membershipLimit: number }
      /** API tokens (`knit.auth.apiTokens.*`). */
      apiTokens: { enabled: boolean, create: 'authenticated' | 'staff', maxLifetime: number }
    }
    /** Rate limits for resources, endpoints and uploads (`knit.rateLimit.*`); the numbers are per caller per minute. */
    rateLimit: { enabled: boolean, store: 'database' | 'memory', writes: number, uploads: number, reads: number }
    telemetry: { enabled: boolean, serviceName: string }
    security: {
      csrf: boolean
      trustedOrigins: string[]
      csrfExempt: string[]
      csp: boolean
      cspReportOnly: boolean
      cspExtra: string
      frameOptions: '' | 'DENY' | 'SAMEORIGIN'
      referrerPolicy: string
      crossOriginOpenerPolicy: string
      hstsSeconds: number
      hstsIncludeSubdomains: boolean
      hstsPreload: boolean
      trustProxy: boolean
      maxBodySize: number
      maxBodySizeExempt: string[]
    }
    tasks: { backend: 'immediate' | 'database', serverWorker: Toggle, pollInterval: number, maxAttempts: number, retryDelay: number, staleAfter: number }
    cache: { driver: 'memory' | 'fs' | 'redis', base: string, url: string, ttl: number, maxEntries: number }
    realtime: { backend: 'memory' | 'postgres', heartbeat: number, history: number, maxPayload: number, maxChannels: number }
    storage: {
      driver: 'fs' | 's3'
      dir: string
      maxSize: number
      allowedTypes: string[]
      s3: { endpoint: string, region: string, bucket: string, accessKeyId: string, secretAccessKey: string }
    }
  }
  /** Auth settings (`NUXT_BETTER_AUTH_*`). */
  betterAuth: { secret: string, url: string, appName: string, requireEmailVerification: boolean, rateLimit: boolean, trustProxy: boolean }
  /** Email settings (`NUXT_MAIL_*`). */
  mail: { mailer: '' | 'console' | 'smtp' | 'memory', url: string, from: string }
}

/** @internal One thing wrong with the configuration. */
export interface ConfigProblem {
  /** The error code; its page explains the fix (docs/errors/<code>.md). */
  code: 'KNIT_E1001' | 'KNIT_E1002' | 'KNIT_E1003' | 'KNIT_E1004'
  /** The environment variable to change. */
  env: string
  /** The `runtimeConfig` path, or `env:NAME`. */
  path: string
  /** One line: what is wrong, what the setting does, and an example. */
  message: string
  /** `error` stops startup; `warning` is reported only. */
  level: 'error' | 'warning'
}

/** @internal Options for `parseKnitConfig()`. */
export interface ParseConfigOptions {
  /** Production rules apply (the auth secret is required). */
  production: boolean
  /** The environment, for `DATABASE_URL` and unknown-variable warnings. Default: none. */
  env?: Readonly<Record<string, string | undefined>>
}

/** @internal What `parseKnitConfig()` returns. */
export interface ParsedConfig {
  /** The checked, normalised settings (defaults in place of invalid values). */
  config: KnitConfig
  /** Everything wrong with the input; empty when the configuration is valid. */
  problems: ConfigProblem[]
}

function getPath(source: unknown, path: string): unknown {
  let value: unknown = source
  for (const key of path.split('.')) {
    if (typeof value !== 'object' || value === null) return undefined
    value = (value as Record<string, unknown>)[key]
  }
  return value
}

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.')
  let node = target
  for (const key of keys.slice(0, -1)) {
    node[key] ??= {}
    node = node[key] as Record<string, unknown>
  }
  node[keys.at(-1)!] = value
}

const TRUE = new Set(['true', '1', 'yes', 'on'])
const FALSE = new Set(['false', '0', 'no', 'off'])

/** Shows a value the way it was given, hiding secrets. */
function shown(value: unknown, s: SettingSpec): string {
  if (s.secret) return '(hidden)'
  return typeof value === 'string' ? `"${value}"` : JSON.stringify(value)
}

function describeKind(kind: SettingKind): string {
  switch (kind.type) {
    case 'boolean': return 'true or false'
    case 'integer': return kind.min !== undefined ? `a whole number of at least ${kind.min}` : 'a whole number'
    case 'enum': return `one of ${kind.choices.filter(Boolean).join(', ')}${kind.choices.includes('') ? ' (or empty)' : ''}`
    case 'toggle': return 'dev, always or never'
    case 'url': return `a ${kind.protocols.map(p => `${p}://`).join(' or ')} URL`
    case 'list': return 'a comma-separated list'
    default: return 'text'
  }
}

/** A setting's default, normalised (`''` stays `''`; a list default becomes an array). */
function defaultValue(s: SettingSpec): unknown {
  if (s.kind.type === 'list') return String(s.default).split(/[\s,]+/).filter(Boolean)
  if (s.default === '') return ''
  const parsed = parseValue(s.default, s)
  return 'value' in parsed ? parsed.value : s.default
}

/** Parses one value; returns the normalised value or an explanation of why it isn't valid. */
function parseValue(raw: unknown, s: SettingSpec): { value: unknown } | { error: string } {
  const kind = s.kind
  const blank = raw === undefined || raw === null || raw === ''
  // Unset or empty: the default (an empty variable is how most hosts "unset" one).
  if (blank) return { value: defaultValue(s) }
  switch (kind.type) {
    case 'string':
      return typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean' ? { value: String(raw) } : { error: 'is not text' }
    case 'boolean': {
      if (typeof raw === 'boolean') return { value: raw }
      const text = String(raw).trim().toLowerCase()
      if (TRUE.has(text)) return { value: true }
      if (FALSE.has(text)) return { value: false }
      return { error: `must be ${describeKind(kind)}` }
    }
    case 'integer': {
      const number = typeof raw === 'number' ? raw : /^\s*-?\d+\s*$/.test(String(raw)) ? Number(raw) : Number.NaN
      if (!Number.isInteger(number)) return { error: `must be ${describeKind(kind)}` }
      if (kind.min !== undefined && number < kind.min) return { error: `must be at least ${kind.min}` }
      if (kind.max !== undefined && number > kind.max) return { error: `must be at most ${kind.max}` }
      return { value: number }
    }
    case 'enum': {
      const text = String(raw).trim()
      const key = kind.caseSensitive ? text : text.toLowerCase()
      const match = kind.choices.find(choice => (kind.caseSensitive ? choice : choice.toLowerCase()) === key)
      if (match !== undefined) return { value: match }
      const alias = kind.aliases?.[key]
      if (alias) return { value: alias }
      const refused = kind.refused?.[key]
      if (refused) return { error: refused }
      return { error: `must be ${describeKind(kind)}` }
    }
    case 'toggle': {
      const text = String(raw).trim().toLowerCase()
      if (text === 'dev' || text === 'always' || text === 'never') return { value: text }
      if (typeof raw === 'boolean' || TRUE.has(text) || FALSE.has(text)) return { error: `must be dev, always or never (for "${String(raw)}", write ${TRUE.has(text) || raw === true ? 'always' : 'never'})` }
      return { error: `must be ${describeKind(kind)}` }
    }
    case 'url': {
      const text = String(raw).trim()
      let url: URL
      try {
        url = new URL(text)
      }
      catch {
        return { error: `must be ${describeKind(kind)}` }
      }
      const protocol = url.protocol.slice(0, -1).toLowerCase()
      if (!kind.protocols.includes(protocol)) return { error: `must be ${describeKind(kind)} (got ${protocol}://)` }
      // Site URLs are joined with paths later: no trailing slash.
      return { value: protocol === 'http' || protocol === 'https' ? text.replace(/\/+$/, '') : text }
    }
    case 'list': {
      const items = Array.isArray(raw)
        ? raw.map(item => String(item).trim()).filter(Boolean)
        : String(raw).split(/[\s,]+/).map(item => item.trim()).filter(Boolean)
      for (const item of items) {
        if (kind.item === 'origin') {
          try {
            const url = new URL(item)
            if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: `has "${item}", which is not an http(s) origin` }
          }
          catch {
            return { error: `has "${item}", which is not an origin like https://app.example.com` }
          }
        }
        if (kind.item === 'path' && !item.startsWith('/')) return { error: `has "${item}", which is not a path starting with /` }
        if (kind.item === 'host' && !/^\.?[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/i.test(item)) return { error: `has "${item}", which is not a host name like myapp.test (no scheme, port or path)` }
        if (kind.item === 'mime' && !/^[\w.+-]+\/(?:\*|[\w.+-]+)$/.test(item)) return { error: `has "${item}", which is not a MIME type like image/png or image/*` }
      }
      return { value: items }
    }
  }
}

function problem(code: ConfigProblem['code'], s: SettingSpec, message: string): ConfigProblem {
  const example = s.example !== undefined ? ` Example: ${s.env}=${s.example}` : ''
  return { code, env: s.env, path: s.path, level: 'error', message: `${message} ${s.description}${example}` }
}

/**
 * @internal
 * Checks and normalises Knit's settings. `source` is `useRuntimeConfig()` on the server (values
 * already coerced by Nuxt) or the CLI's view of it (raw strings from the environment): both work.
 * Invalid values fall back to their defaults in `config` and are listed in `problems`.
 */
export function parseKnitConfig(source: unknown, options: ParseConfigOptions): ParsedConfig {
  const env = options.env ?? {}
  const values: Record<string, unknown> = {}
  const problems: ConfigProblem[] = []

  /** Where an env-only setting lands in `KnitConfig`. */
  const ENV_KEYS: Record<string, string> = { DATABASE_URL: 'databaseUrl', DATABASE_DIRECT_URL: 'databaseDirectUrl' }
  const target = (s: SettingSpec): string => s.path.startsWith('env:') ? ENV_KEYS[s.env]! : s.path
  for (const s of SETTINGS) {
    const raw = s.path.startsWith('env:') ? env[s.env] : getPath(source, s.path)
    const result = s.internal ? { value: raw ?? s.default } : parseValue(raw, s)
    if ('error' in result) {
      problems.push(problem('KNIT_E1001', s, `${s.env} is ${shown(raw, s)}: it ${result.error}.`))
      setPath(values, target(s), defaultValue(s))
    }
    else {
      setPath(values, target(s), result.value)
    }
  }

  const config = values as unknown as KnitConfig
  const need = (path: string, message: string, code: ConfigProblem['code'] = 'KNIT_E1002'): void => {
    const s = SETTINGS_BY_PATH.get(path)!
    problems.push(problem(code, s, message))
  }

  // Settings that only make sense together.
  if (config.mail.mailer === 'smtp' && !config.mail.url) need('mail.url', 'NUXT_MAIL_MAILER is smtp but NUXT_MAIL_URL is not set.')
  if (config.knit.cache.driver === 'redis' && !config.knit.cache.url) need('knit.cache.url', 'NUXT_KNIT_CACHE_DRIVER is redis but NUXT_KNIT_CACHE_URL is not set.')
  if (config.knit.storage.driver === 's3') {
    for (const key of ['endpoint', 'region', 'bucket', 'accessKeyId', 'secretAccessKey'] as const) {
      if (!config.knit.storage.s3[key]) need(`knit.storage.s3.${key}`, `NUXT_KNIT_STORAGE_DRIVER is s3 but ${envName(`knit.storage.s3.${key}`)} is not set.`)
    }
  }
  if (config.databaseDirectUrl && !config.databaseUrl) need('env:DATABASE_URL', 'DATABASE_DIRECT_URL is set but DATABASE_URL is not: the direct URL is a second way into the same Postgres database.')
  if (config.knit.realtime.backend === 'postgres' && !config.databaseUrl) need('env:DATABASE_URL', 'NUXT_KNIT_REALTIME_BACKEND is postgres, which needs DATABASE_URL.')
  for (const id of SOCIAL_PROVIDERS) {
    const { clientId, clientSecret } = config.knit.auth.providers[id]
    const prefix = `knit.auth.providers.${id}`
    if (clientId && !clientSecret) need(`${prefix}.clientSecret`, `${envName(`${prefix}.clientId`)} is set but ${envName(`${prefix}.clientSecret`)} is not: ${SOCIAL_PROVIDER_INFO[id].label} sign-in needs both.`)
    if (clientSecret && !clientId) need(`${prefix}.clientId`, `${envName(`${prefix}.clientSecret`)} is set but ${envName(`${prefix}.clientId`)} is not: ${SOCIAL_PROVIDER_INFO[id].label} sign-in needs both.`)
  }
  const oidc = config.knit.auth.oidc
  if (oidc.discoveryUrl && !oidc.clientId) need('knit.auth.oidc.clientId', 'NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL is set but NUXT_KNIT_AUTH_OIDC_CLIENT_ID is not: OpenID Connect sign-in needs both.')
  if ((oidc.clientId || oidc.clientSecret) && !oidc.discoveryUrl) need('knit.auth.oidc.discoveryUrl', 'An OpenID Connect client id or secret is set but NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL is not: OpenID Connect sign-in needs the provider\'s discovery URL.')
  if (options.production && !config.betterAuth.secret) need('betterAuth.secret', 'NUXT_BETTER_AUTH_SECRET is not set, and production needs it.', 'KNIT_E1003')

  problems.push(...unknownEnvProblems(env))
  return { config, problems }
}

/**
 * @internal
 * The sign-in methods the settings turn on, e.g. `['password', 'github', 'oidc', 'two-factor (staff)', 'passkeys']`.
 * Used by `manage describe`.
 * @param config Validated settings from `parseKnitConfig()` (or `useKnitConfig()`).
 */
export function enabledSignInMethods(config: KnitConfig): string[] {
  const auth = config.knit.auth
  return [
    'password',
    ...SOCIAL_PROVIDERS.filter(id => auth.providers[id].clientId && auth.providers[id].clientSecret),
    ...(auth.oidc.discoveryUrl && auth.oidc.clientId ? ['oidc'] : []),
    ...(auth.twoFactor === 'off' ? [] : [`two-factor (${auth.twoFactor})`]),
    ...(auth.passkeys ? ['passkeys'] : []),
  ]
}

/** Edit distance, for "did you mean". */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = current
    }
  }
  return row[b.length]!
}

/** @internal The known variable closest to `name`, when it is close enough to be a typo. */
export function closestSetting(name: string): SettingSpec | undefined {
  let best: { spec: SettingSpec, score: number } | undefined
  for (const s of SETTINGS) {
    const score = distance(name, s.env)
    if (!best || score < best.score) best = { spec: s, score }
  }
  return best && best.score <= Math.max(3, Math.floor(name.length / 5)) ? best.spec : undefined
}

/** @internal `NUXT_KNIT_*`, `NUXT_BETTER_AUTH_*` and `NUXT_MAIL_*` variables that set nothing. */
export function unknownEnvProblems(env: Readonly<Record<string, string | undefined>>): ConfigProblem[] {
  const known = new Set(SETTINGS.map(s => s.env))
  const problems: ConfigProblem[] = []
  for (const name of Object.keys(env).sort()) {
    if (!ENV_PREFIXES.some(prefix => name.startsWith(prefix)) || known.has(name)) continue
    const guess = closestSetting(name)
    problems.push({
      code: 'KNIT_E1004',
      env: name,
      path: '',
      level: 'warning',
      message: `${name} is not a Knit setting, so it does nothing.${guess ? ` Did you mean ${guess.env}?` : ''} Every setting is listed in docs/configuration.md.`,
    })
  }
  return problems
}

/** @internal All problems as one message, for an error thrown at startup; each line ends with its code and page. */
export function formatConfigProblems(problems: readonly ConfigProblem[]): string {
  const errors = problems.filter(p => p.level === 'error')
  return `[knit:config] ${errors.length} setting(s) need fixing before Knit can start:\n${errors.map(p => `  - ${p.message} (${p.code}: ${errorDocsUrl(p.code)})`).join('\n')}`
}

// --- Documentation ------------------------------------------------------------------------------

/** How a default reads in the docs. */
function formatDefault(s: SettingSpec): string {
  if (s.default === '') {
    if (s.path === 'betterAuth.secret') return 'dev-only secret'
    return '—'
  }
  if (s.path === 'knit.storage.maxSize') return '`10485760` (10 MiB)'
  if (s.path === 'knit.security.maxBodySize') return '`1048576` (1 MiB)'
  if (s.path === 'knit.storage.allowedTypes') return 'images, PDF, text, CSV, zip'
  if (s.path === 'knit.auth.organizations.invitationExpiresIn') return '`172800` (48 hours)'
  return `\`${String(s.default)}\``
}

/**
 * @internal
 * The settings tables for docs/configuration.md, one per group (between the
 * `<!-- settings:start -->` and `<!-- settings:end -->` markers). Kept in step by a unit test;
 * regenerate with `pnpm docs:config`.
 */
export function settingsMarkdown(): string {
  const escape = (text: string): string => text.replace(/\|/g, '\\|')
  return SETTING_GROUPS.map((group) => {
    const rows = SETTINGS.filter(s => s.group === group && !s.internal).map((s) => {
      const example = s.example !== undefined ? ` Example: \`${escape(s.example)}\`.` : ''
      return `| \`${s.env}\` | ${formatDefault(s)} | ${escape(s.description)}${example} |`
    })
    return [`### ${group}`, '', '| Variable | Default | What it does |', '| --- | --- | --- |', ...rows].join('\n')
  }).join('\n\n')
}

/** @internal Start marker of the generated settings tables in docs/configuration.md. */
export const SETTINGS_DOC_START = '<!-- settings:start (generated from packages/core/shared/config-schema.ts: run `pnpm docs:config`) -->'
/** @internal End marker of the generated settings tables in docs/configuration.md. */
export const SETTINGS_DOC_END = '<!-- settings:end -->'

/** @internal `markdown` with the generated settings tables put between the markers. */
export function withSettingsTables(markdown: string): string {
  const start = markdown.indexOf(SETTINGS_DOC_START)
  const end = markdown.indexOf(SETTINGS_DOC_END)
  // internal: docs tooling; the page in this repo always has the markers
  if (start === -1 || end === -1 || end < start) throw new Error('docs/configuration.md needs the settings:start and settings:end markers.')
  return `${markdown.slice(0, start + SETTINGS_DOC_START.length)}\n\n${settingsMarkdown()}\n\n${markdown.slice(end)}`
}
