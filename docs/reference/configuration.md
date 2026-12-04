# Configuration

Every setting, its environment variable, default and meaning. In server code, read them with `useKnitConfig()`. For concepts and examples, read the [guide](../configuration.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## Database

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | — | — | Postgres connection string. Empty: the embedded database (PGlite) in `knit.dataDir`. Example: `postgres://knit:secret@localhost:5432/knit`. |
| `DATABASE_DIRECT_URL` | — | — | A direct (not pooled) connection to the same database, used for migrations and the realtime listener, which need a session of their own. Set it when `DATABASE_URL` goes through a transaction pooler (PgBouncer, a provider's pooled URL). Empty: `DATABASE_URL`. Example: `postgres://knit:secret@db.internal:5432/knit`. |
| `NUXT_KNIT_DATABASE_POOL_MAX` | `knit.database.poolMax` | `10` | Most Postgres connections one server process opens. Instances × this must stay below the database's (or pooler's) connection limit. Example: `20`. |
| `NUXT_KNIT_DATABASE_IDLE_TIMEOUT` | `knit.database.idleTimeout` | `10` | Seconds an unused Postgres connection stays open; 0 keeps it. Example: `30`. |
| `NUXT_KNIT_DATABASE_STATEMENT_TIMEOUT` | `knit.database.statementTimeout` | `0` | Cancel a query that runs longer than this many milliseconds; 0 means no limit. Example: `15000`. |
| `NUXT_KNIT_DATABASE_SSL` | `knit.database.ssl` | — | TLS to Postgres: `require` (encrypted, certificate verified), `no-verify` (encrypted, any certificate: some managed providers need it), or empty (as the URL's `sslmode` says). Example: `require`. |
| `NUXT_KNIT_DATA_DIR` | `knit.dataDir` | — | Where the embedded database (PGlite) keeps its files; relative paths resolve against the app folder. Empty: `.data/pglite`. `memory://` keeps it in memory (tests). Example: `/data/pglite`. |
| `NUXT_KNIT_MIGRATIONS_DIR` | `knit.migrationsDir` | — | Read migrations from this folder instead of the copy bundled into the build; relative paths resolve against the app folder. Example: `server/database/migrations`. |
| `NUXT_KNIT_AUTO_MIGRATE` | `knit.autoMigrate` | `dev` | Apply pending migrations at startup: `dev` (only under `nuxt dev`), `always` or `never`. Example: `always`. |
| `NUXT_KNIT_ALLOW_SETUP` | `knit.allowSetup` | `dev` | Allow the first-admin setup page at /admin/setup while no admin exists: `dev`, `always` or `never`. Example: `never`. |
| `NUXT_KNIT_HISTORY_KEEP_DAYS` | `knit.history.keepDays` | `0` | Days to keep model change history (`knit_history`, for models with `history` in their meta); a daily task deletes older entries. 0 keeps it forever. Example: `365`. |

## Site

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_SITE_URL` | `knit.siteUrl` | — | Public base URL for sitemaps and feeds. Empty: `NUXT_BETTER_AUTH_URL`, then the request. Example: `https://example.com`. |
| `NUXT_KNIT_DEV_ALLOWED_HOSTS` | `knit.dev.allowedHosts` | — | Development only: more host names the Knit DevTools page works under, comma-separated (a tunnel, a dev container, a name on your network); a leading dot also covers subdomains. Empty: only `localhost`, `*.localhost`, `127.0.0.1` and `[::1]`, from this machine. A listed host gets the page from any address, so list only names you control. Example: `myapp.test,.tunnel.example.dev`. |

## Auth

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_BETTER_AUTH_SECRET` | `betterAuth.secret` | — | Signs sessions and tokens. Required in production: at least 32 random characters (`openssl rand -base64 32`). Example: `$(openssl rand -base64 32)`. |
| `NUXT_BETTER_AUTH_URL` | `betterAuth.url` | — | The app's public URL, used in auth emails and to check request origins. Empty: taken from each request (fine in development). Example: `https://example.com`. |
| `NUXT_BETTER_AUTH_APP_NAME` | `betterAuth.appName` | `Knit` | Site name in auth emails. Example: `Acme`. |
| `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION` | `betterAuth.requireEmailVerification` | `false` | Block sign-in until the email address is verified. Example: `true`. |
| `NUXT_BETTER_AUTH_RATE_LIMIT` | `betterAuth.rateLimit` | `true` | Rate-limit sign-in, sign-up and password-reset requests. Example: `false`. |
| `NUXT_BETTER_AUTH_TRUST_PROXY` | `betterAuth.trustProxy` | `false` | Read the client IP for rate limiting from `X-Forwarded-For` (only behind a proxy you control). Example: `true`. |

## Sign-in

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_ID` | `knit.auth.providers.github.clientId` | — | GitHub OAuth client id. With the secret, adds "Sign in with GitHub"; the callback URL to register is `<site>/api/auth/callback/github`. Example: `github-client-id`. |
| `NUXT_KNIT_AUTH_PROVIDERS_GITHUB_CLIENT_SECRET` | `knit.auth.providers.github.clientSecret` | — | GitHub OAuth client secret. Example: `github-client-secret`. |
| `NUXT_KNIT_AUTH_PROVIDERS_GOOGLE_CLIENT_ID` | `knit.auth.providers.google.clientId` | — | Google OAuth client id. With the secret, adds "Sign in with Google"; the callback URL to register is `<site>/api/auth/callback/google`. Example: `google-client-id`. |
| `NUXT_KNIT_AUTH_PROVIDERS_GOOGLE_CLIENT_SECRET` | `knit.auth.providers.google.clientSecret` | — | Google OAuth client secret. Example: `google-client-secret`. |
| `NUXT_KNIT_AUTH_PROVIDERS_MICROSOFT_CLIENT_ID` | `knit.auth.providers.microsoft.clientId` | — | Microsoft OAuth client id. With the secret, adds "Sign in with Microsoft"; the callback URL to register is `<site>/api/auth/callback/microsoft`. Example: `microsoft-client-id`. |
| `NUXT_KNIT_AUTH_PROVIDERS_MICROSOFT_CLIENT_SECRET` | `knit.auth.providers.microsoft.clientSecret` | — | Microsoft OAuth client secret. Example: `microsoft-client-secret`. |
| `NUXT_KNIT_AUTH_PROVIDERS_DISCORD_CLIENT_ID` | `knit.auth.providers.discord.clientId` | — | Discord OAuth client id. With the secret, adds "Sign in with Discord"; the callback URL to register is `<site>/api/auth/callback/discord`. Example: `discord-client-id`. |
| `NUXT_KNIT_AUTH_PROVIDERS_DISCORD_CLIENT_SECRET` | `knit.auth.providers.discord.clientSecret` | — | Discord OAuth client secret. Example: `discord-client-secret`. |
| `NUXT_KNIT_AUTH_PROVIDERS_GITLAB_CLIENT_ID` | `knit.auth.providers.gitlab.clientId` | — | GitLab OAuth client id. With the secret, adds "Sign in with GitLab"; the callback URL to register is `<site>/api/auth/callback/gitlab`. Example: `gitlab-client-id`. |
| `NUXT_KNIT_AUTH_PROVIDERS_GITLAB_CLIENT_SECRET` | `knit.auth.providers.gitlab.clientSecret` | — | GitLab OAuth client secret. Example: `gitlab-client-secret`. |
| `NUXT_KNIT_AUTH_PROVIDERS_APPLE_CLIENT_ID` | `knit.auth.providers.apple.clientId` | — | Apple OAuth client id. With the secret, adds "Sign in with Apple"; the callback URL to register is `<site>/api/auth/callback/apple`. Example: `apple-client-id`. |
| `NUXT_KNIT_AUTH_PROVIDERS_APPLE_CLIENT_SECRET` | `knit.auth.providers.apple.clientSecret` | — | Apple OAuth client secret. Example: `apple-client-secret`. |
| `NUXT_KNIT_AUTH_OIDC_DISCOVERY_URL` | `knit.auth.oidc.discoveryUrl` | — | OpenID Connect discovery document of a generic sign-in provider (Keycloak, Authentik, Okta, Entra ID, …). Turns on the `oidc` provider together with the client id; its callback URL is `<site>/api/auth/callback/oidc`. Example: `https://id.example.com/realms/acme/.well-known/openid-configuration`. |
| `NUXT_KNIT_AUTH_OIDC_CLIENT_ID` | `knit.auth.oidc.clientId` | — | Client id registered at the OpenID Connect provider. Example: `knit-web`. |
| `NUXT_KNIT_AUTH_OIDC_CLIENT_SECRET` | `knit.auth.oidc.clientSecret` | — | Client secret registered at the OpenID Connect provider (empty for a public client). Example: `oidc-client-secret`. |
| `NUXT_KNIT_AUTH_OIDC_LABEL` | `knit.auth.oidc.label` | `Single sign-on` | Label of the OpenID Connect sign-in button. Example: `Acme SSO`. |
| `NUXT_KNIT_AUTH_TWO_FACTOR` | `knit.auth.twoFactor` | `optional` | Two-factor authentication (authenticator app codes and backup codes): `off`, `optional` (users may turn it on), or `staff` (staff and superusers must enrol before they can use the admin). Example: `staff`. |
| `NUXT_KNIT_AUTH_PASSKEYS` | `knit.auth.passkeys` | `true` | Let users register passkeys (WebAuthn) and sign in with them. The relying party is the host of `NUXT_KNIT_SITE_URL` or `NUXT_BETTER_AUTH_URL` (the request's host in development). Example: `false`. |
| `NUXT_KNIT_AUTH_SESSION_CACHE` | `knit.auth.sessionCache` | `60` | Seconds a session read may be answered from a signed cookie and cached permissions instead of the database. Pages and `GET` requests use it; writes and the admin API always ask the database. A ban, a revoked session or changed permissions reach cached reads within this time. `0` asks the database every time. Example: `0`. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_ENABLED` | `knit.auth.organizations.enabled` | `false` | Organizations: users create organizations, invite members by email and switch the active one; policies can scope rows to it (docs/organizations.md). Off: the `/api/auth/organization/*` routes answer 404 and the pages are hidden. Example: `true`. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_ALLOW_USER_TO_CREATE` | `knit.auth.organizations.allowUserToCreate` | `true` | Let every signed-in user create organizations. Off: only superusers can (from the admin or the server). Example: `false`. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_CREATOR_ROLE` | `knit.auth.organizations.creatorRole` | `owner` | The role the creator of an organization gets. Only `owner` is accepted; the setting remains so that existing env files keep working. Example: `owner`. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_INVITATION_EXPIRES_IN` | `knit.auth.organizations.invitationExpiresIn` | `172800` | How long an invitation link works, in seconds. Example: `604800`. |
| `NUXT_KNIT_AUTH_ORGANIZATIONS_MEMBERSHIP_LIMIT` | `knit.auth.organizations.membershipLimit` | `100` | The most members one organization may have. Example: `500`. |
| `NUXT_KNIT_AUTH_API_TOKENS_ENABLED` | `knit.auth.apiTokens.enabled` | `false` | API tokens: users create tokens that scripts, apps and other servers send as `Authorization: Bearer …` to call resources and endpoints as them (docs/api-tokens.md). Off: a token is not accepted anywhere. Example: `true`. |
| `NUXT_KNIT_AUTH_API_TOKENS_CREATE` | `knit.auth.apiTokens.create` | `authenticated` | Who may create tokens for themselves on the account page: every signed-in user (`authenticated`) or only `staff`. Superusers and `pnpm manage createtoken` can always create one. Example: `staff`. |
| `NUXT_KNIT_AUTH_API_TOKENS_MAX_LIFETIME` | `knit.auth.apiTokens.maxLifetime` | `0` | The longest a token may live, in days; a token created without an expiry gets this one. 0: tokens may live until revoked. Example: `90`. |

## Email

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_MAIL_MAILER` | `mail.mailer` | — | How mail is sent: `console` (printed), `smtp` or `memory` (kept for tests). Empty: `smtp` when `NUXT_MAIL_URL` is set, else `console`. Example: `smtp`. |
| `NUXT_MAIL_URL` | `mail.url` | — | SMTP connection URL. Example: `smtp://user:password@smtp.example.com:587`. |
| `NUXT_MAIL_FROM` | `mail.from` | `Knit <webmaster@localhost>` | Default sender. Example: `Acme <hello@example.com>`. |

## Security

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_SECURITY_CSRF` | `knit.security.csrf` | `true` | Reject cross-site, cookie-authenticated POST, PUT, PATCH and DELETE requests to /api/** and to `defineEndpoint()` routes outside it. Example: `true`. |
| `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS` | `knit.security.trustedOrigins` | — | More origins allowed to send state-changing requests, comma-separated. Example: `https://app.example.com,https://admin.example.com`. |
| `NUXT_KNIT_SECURITY_CSRF_EXEMPT` | `knit.security.csrfExempt` | — | Path prefixes the CSRF check skips (webhooks), comma-separated. Example: `/api/webhooks/`. |
| `NUXT_KNIT_SECURITY_CSP` | `knit.security.csp` | `true` | Send a Content-Security-Policy with per-request nonces. In development with Nuxt DevTools on, it also allows what DevTools loads from other hosts (Iconify icons, module favicons, the Icônes tab); production is unaffected. Example: `true`. |
| `NUXT_KNIT_SECURITY_CSP_REPORT_ONLY` | `knit.security.cspReportOnly` | `false` | Send `Content-Security-Policy-Report-Only` instead of enforcing. Example: `true`. |
| `NUXT_KNIT_SECURITY_CSP_EXTRA` | `knit.security.cspExtra` | — | Extra CSP sources merged into the defaults. Example: `img-src https://cdn.example.com; connect-src https://api.example.com`. |
| `NUXT_KNIT_SECURITY_FRAME_OPTIONS` | `knit.security.frameOptions` | `DENY` | `X-Frame-Options`: `DENY`, `SAMEORIGIN` or empty (not sent). Development uses `SAMEORIGIN` so Nuxt DevTools can frame the app. Example: `SAMEORIGIN`. |
| `NUXT_KNIT_SECURITY_REFERRER_POLICY` | `knit.security.referrerPolicy` | `same-origin` | `Referrer-Policy`; empty: not sent. Example: `strict-origin-when-cross-origin`. |
| `NUXT_KNIT_SECURITY_CROSS_ORIGIN_OPENER_POLICY` | `knit.security.crossOriginOpenerPolicy` | `same-origin` | `Cross-Origin-Opener-Policy`; empty: not sent. Example: `same-origin-allow-popups`. |
| `NUXT_KNIT_SECURITY_HSTS_SECONDS` | `knit.security.hstsSeconds` | `31536000` | `Strict-Transport-Security` max-age for HTTPS responses in production; 0 turns it off. Example: `63072000`. |
| `NUXT_KNIT_SECURITY_HSTS_INCLUDE_SUBDOMAINS` | `knit.security.hstsIncludeSubdomains` | `true` | Add `includeSubDomains` to HSTS. Example: `false`. |
| `NUXT_KNIT_SECURITY_HSTS_PRELOAD` | `knit.security.hstsPreload` | `false` | Add `preload` to HSTS. Example: `true`. |
| `NUXT_KNIT_SECURITY_TRUST_PROXY` | `knit.security.trustProxy` | `false` | Trust `X-Forwarded-Proto` and `X-Forwarded-Host` from a reverse proxy. Example: `true`. |
| `NUXT_KNIT_SECURITY_MAX_BODY_SIZE` | `knit.security.maxBodySize` | `1048576` | Largest request body, in bytes, for every route except uploads (`NUXT_KNIT_STORAGE_MAX_SIZE` sets theirs); bigger bodies get 413, chunked ones included. 0 turns the limit off. Example: `5242880`. |
| `NUXT_KNIT_SECURITY_MAX_BODY_SIZE_EXEMPT` | `knit.security.maxBodySizeExempt` | — | Path prefixes the body size limit skips (your own upload or import endpoints, which must then limit what they read), comma-separated. Example: `/api/imports/`. |
| `NUXT_KNIT_RATE_LIMIT_ENABLED` | `knit.rateLimit.enabled` | `true` | Rate limit resources, endpoints and uploads. Off: only the sign-in limits (`NUXT_BETTER_AUTH_RATE_LIMIT`) remain. Example: `false`. |
| `NUXT_KNIT_RATE_LIMIT_STORE` | `knit.rateLimit.store` | `database` | Where counts are kept: `database` (the `knit_rate_limit` table, shared by every instance) or `memory` (one process). Example: `memory`. |
| `NUXT_KNIT_RATE_LIMIT_WRITES` | `knit.rateLimit.writes` | `120` | Writes to resources and endpoints one caller may make per minute, unless the route sets its own `rateLimit`; 0 is no limit. Example: `600`. |
| `NUXT_KNIT_RATE_LIMIT_UPLOADS` | `knit.rateLimit.uploads` | `30` | Upload requests one caller may make per minute; 0 is no limit. Example: `100`. |
| `NUXT_KNIT_RATE_LIMIT_READS` | `knit.rateLimit.reads` | `0` | Reads from resources and endpoints one caller may make per minute, unless the route sets its own `rateLimit`; 0 (the default) is no limit. Example: `600`. |

## Logging

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_LOG_LEVEL` | `knit.log.level` | — | Lowest level logged. Empty: `debug` in development, `info` in production. Example: `warn`. |
| `NUXT_KNIT_LOG_FORMAT` | `knit.log.format` | — | Output format. Empty: `pretty` in development, `json` in production. Example: `json`. |
| `NUXT_KNIT_LOG_REQUESTS` | `knit.log.requests` | `true` | Log one line per request. Example: `false`. |
| `NUXT_KNIT_LOG_REDACT` | `knit.log.redact` | — | More field paths to redact from logs, comma-separated. Example: `body.cardNumber,headers.x-api-key`. |

## Telemetry

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_TELEMETRY_ENABLED` | `knit.telemetry.enabled` | `false` | Send OpenTelemetry traces for requests, queries, tasks, realtime, mail and cache. Needs the OpenTelemetry packages installed; the exporter is configured with the standard `OTEL_*` variables (docs/observability.md). Example: `true`. |
| `NUXT_KNIT_TELEMETRY_SERVICE_NAME` | `knit.telemetry.serviceName` | `knit` | The service name on every span, unless `OTEL_SERVICE_NAME` is set. Example: `acme-web`. |

## Tasks

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_TASKS_BACKEND` | `knit.tasks.backend` | `immediate` | `immediate` runs a task in-process when it is enqueued; `database` queues it in `knit_task` for a worker (retries, schedules across processes). Example: `database`. |
| `NUXT_KNIT_TASKS_SERVER_WORKER` | `knit.tasks.serverWorker` | `always` | Let the web server process the database queue itself: `dev`, `always` or `never` (run `pnpm manage worker` separately). Example: `never`. |
| `NUXT_KNIT_TASKS_POLL_INTERVAL` | `knit.tasks.pollInterval` | `1000` | How often the worker checks the queue, in milliseconds. Example: `500`. |
| `NUXT_KNIT_TASKS_MAX_ATTEMPTS` | `knit.tasks.maxAttempts` | `3` | Default attempts per task (1 means no retries). Example: `5`. |
| `NUXT_KNIT_TASKS_STALE_AFTER` | `knit.tasks.staleAfter` | `3600` | Only for tasks claimed before 0.7.1 (without a lease): one running longer than this many seconds is treated as interrupted and released by the next periodic check. Newer tasks hold a lease that their worker renews, and are released soon after it lapses. Example: `7200`. |
| `NUXT_KNIT_TASKS_RETRY_DELAY` | `knit.tasks.retryDelay` | `10` | Base delay before a retry, in seconds; doubles with each attempt. Example: `30`. |

## Cache

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_CACHE_DRIVER` | `knit.cache.driver` | `memory` | Where `cached()` and `useCache()` store values: `memory` (one process), `fs` or `redis` (shared). Example: `redis`. |
| `NUXT_KNIT_CACHE_BASE` | `knit.cache.base` | — | Folder for the `fs` driver. Empty: `.data/cache` in the app folder. Example: `/data/cache`. |
| `NUXT_KNIT_CACHE_URL` | `knit.cache.url` | — | Redis URL for the `redis` driver. Example: `redis://localhost:6379/0`. |
| `NUXT_KNIT_CACHE_TTL` | `knit.cache.ttl` | `300` | Default lifetime of a cached value, in seconds; 0 keeps it until it is deleted. Example: `60`. |
| `NUXT_KNIT_CACHE_MAX_ENTRIES` | `knit.cache.maxEntries` | `10000` | Most entries the `memory` driver keeps; past it, the least recently used entry is dropped. Example: `50000`. |

## Realtime

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_REALTIME_BACKEND` | `knit.realtime.backend` | `memory` | `memory` delivers within one process; `postgres` uses LISTEN/NOTIFY on `DATABASE_URL` so every instance gets every message. Example: `postgres`. |
| `NUXT_KNIT_REALTIME_HEARTBEAT` | `knit.realtime.heartbeat` | `25` | Seconds between heartbeats on open SSE and WebSocket connections. Example: `15`. |
| `NUXT_KNIT_REALTIME_HISTORY` | `knit.realtime.history` | `200` | Recent messages kept per process for SSE `Last-Event-ID` replay. Example: `500`. |
| `NUXT_KNIT_REALTIME_MAX_PAYLOAD` | `knit.realtime.maxPayload` | `65536` | Largest serialized message, in bytes. Example: `131072`. |
| `NUXT_KNIT_REALTIME_MAX_CHANNELS` | `knit.realtime.maxChannels` | `20` | Channels one connection may subscribe to. Example: `50`. |

## Storage

| Variable | `runtimeConfig` | Default | Description |
| --- | --- | --- | --- |
| `NUXT_KNIT_STORAGE_DRIVER` | `knit.storage.driver` | `fs` | Where uploads are stored: `fs` (a folder) or `s3` (any S3-compatible service). Example: `s3`. |
| `NUXT_KNIT_STORAGE_DIR` | `knit.storage.dir` | — | Folder for the `fs` driver. Empty: `.data/uploads` in the app folder. Example: `/data/uploads`. |
| `NUXT_KNIT_STORAGE_MAX_SIZE` | `knit.storage.maxSize` | `10485760` | Largest upload, in bytes. Example: `52428800`. |
| `NUXT_KNIT_STORAGE_ALLOWED_TYPES` | `knit.storage.allowedTypes` | `image/png,image/jpeg,image/gif,image/webp,image/avif,application/pdf,text/plain,text/csv,application/zip` | MIME types accepted for upload, comma-separated; `type/*` wildcards work. Example: `image/*,application/pdf`. |
| `NUXT_KNIT_STORAGE_S3_ENDPOINT` | `knit.storage.s3.endpoint` | — | S3 endpoint. Example: `https://s3.eu-central-1.amazonaws.com`. |
| `NUXT_KNIT_STORAGE_S3_REGION` | `knit.storage.s3.region` | — | S3 region (`auto` for Cloudflare R2). Example: `eu-central-1`. |
| `NUXT_KNIT_STORAGE_S3_BUCKET` | `knit.storage.s3.bucket` | — | S3 bucket. Example: `acme-uploads`. |
| `NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID` | `knit.storage.s3.accessKeyId` | — | S3 access key id. Example: `AKIAIOSFODNN7EXAMPLE`. |
| `NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY` | `knit.storage.s3.secretAccessKey` | — | S3 secret access key. Example: `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY`. |

## See also

- [API reference](index.md)
