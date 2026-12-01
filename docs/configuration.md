# Configuration

Environment variables and project settings. Everything is optional in development.

Put them in **`apps/web/.env`**: start from the template with `cp apps/web/.env.example apps/web/.env`. The file sits next to the app it configures (it's hidden in most file browsers because of the leading dot). `pnpm dev` and `pnpm manage` both read it; in production, set real environment variables instead.

### Core, database, auth & email

| Env var | Default | Description |
| --- | --- | --- |
| `NUXT_BETTER_AUTH_SECRET` | insecure dev secret | **Required in production.** At least 32 random characters. |
| `NUXT_BETTER_AUTH_URL` | from the request | Public base URL, e.g. `https://example.com` |
| `DATABASE_URL` | — | `postgres://user:pass@host:5432/db` switches from PGlite to a Postgres server (node-postgres), for the app and `manage` |
| `NUXT_KNIT_DATA_DIR` | `.data/pglite` | PGlite data directory. Relative paths resolve against the app folder (`apps/web`, or the folder holding a deployed `.output`), for the server and `manage` alike |
| `NUXT_KNIT_MIGRATIONS_DIR` | — | Read migrations from this folder at startup instead of the copy bundled into the build |
| `NUXT_KNIT_AUTO_MIGRATE` | `dev` | Apply pending migrations at startup: `dev` · `always` · `never` |
| `NUXT_KNIT_ALLOW_SETUP` | `dev` | First-admin wizard at `/admin/setup`: `dev` · `always` · `never` |
| `NUXT_BETTER_AUTH_APP_NAME` | `Knit` | Site name in auth emails |
| `NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION` | `false` | Block sign-in until the email is verified |
| `NUXT_BETTER_AUTH_RATE_LIMIT` | `true` | BetterAuth rate limiting (keyed on the client IP) |
| `NUXT_BETTER_AUTH_TRUST_PROXY` | `false` | Take the client IP from `X-Forwarded-For`; enable only behind a reverse proxy |
| `NUXT_MAIL_MAILER` | `console` (or `smtp` if a URL is set) | `console` · `smtp` · `memory` |
| `NUXT_MAIL_URL` | — | SMTP connection URL |
| `NUXT_MAIL_FROM` | `Knit <webmaster@localhost>` | Default sender |
| `KNIT_SUPERUSER_PASSWORD` | — | Password for `createsuperuser --noinput` |
| `KNIT_NEW_PASSWORD` | — | New password for `changepassword --noinput` |

### Platform

| Env var | Default | Description |
| --- | --- | --- |
| `NUXT_KNIT_LOG_LEVEL` / `_FORMAT` / `_REQUESTS` / `_REDACT` | `debug`·`pretty` in dev, `info`·`json` in production / `true` / — | Logging; see [Logging](logging.md) |
| `NUXT_KNIT_SITE_URL` | `NUXT_BETTER_AUTH_URL`, then the request | Absolute base URL for sitemaps and feeds |
| `NUXT_KNIT_SECURITY_CSRF` | `true` | Origin-based CSRF guard on cookie-authenticated writes to `/api/**` |
| `NUXT_KNIT_SECURITY_TRUSTED_ORIGINS` | — | Extra origins allowed to write, comma-separated |
| `NUXT_KNIT_SECURITY_CSRF_EXEMPT` | — | Path prefixes exempt from the guard (webhooks), comma-separated |
| `NUXT_KNIT_SECURITY_CSP` / `_CSP_REPORT_ONLY` | `true` / `false` | Nonce-based Content-Security-Policy, optionally report-only |
| `NUXT_KNIT_SECURITY_CSP_EXTRA` | — | Extra sources merged into the policy, e.g. `img-src https://cdn.example.com` |
| `NUXT_KNIT_SECURITY_FRAME_OPTIONS` | `DENY` (`SAMEORIGIN` in dev) | `X-Frame-Options`; empty disables |
| `NUXT_KNIT_SECURITY_REFERRER_POLICY` | `same-origin` | `Referrer-Policy` |
| `NUXT_KNIT_SECURITY_CROSS_ORIGIN_OPENER_POLICY` | `same-origin` | `Cross-Origin-Opener-Policy` |
| `NUXT_KNIT_SECURITY_HSTS_SECONDS` / `_INCLUDE_SUBDOMAINS` / `_PRELOAD` | `31536000` / `true` / `false` | HSTS on HTTPS responses in production (`0` disables) |
| `NUXT_KNIT_SECURITY_TRUST_PROXY` | `false` | Trust `X-Forwarded-Proto/Host` behind a TLS-terminating proxy |
| `NUXT_KNIT_TASKS_BACKEND` | `immediate` | `immediate` (run on enqueue) · `database` (`knit_task` queue with retries) |
| `NUXT_KNIT_TASKS_SERVER_WORKER` | `always` | Whether the web server also processes the database queue: `always` · `dev` · `never` |
| `NUXT_KNIT_TASKS_POLL_INTERVAL` / `_MAX_ATTEMPTS` / `_RETRY_DELAY` | `1000` ms / `3` / `10` s | Queue polling and retry policy |
| `NUXT_KNIT_REALTIME_BACKEND` | `memory` | `memory` (one process) · `postgres` (LISTEN/NOTIFY on `DATABASE_URL`, for several instances or a separate worker); see [Realtime](realtime.md) |
| `NUXT_KNIT_REALTIME_HEARTBEAT` / `_HISTORY` / `_MAX_PAYLOAD` / `_MAX_CHANNELS` | `25` s / `200` / `65536` bytes / `20` | Keep-alive interval, messages kept for SSE `Last-Event-ID` replay, largest message, channels per connection |
| `NUXT_KNIT_CACHE_DRIVER` | `memory` | `memory` · `fs` · `redis` |
| `NUXT_KNIT_CACHE_BASE` / `_URL` / `_TTL` | `.data/cache` / — / `300` | fs directory, Redis URL, default TTL (seconds) |
| `NUXT_KNIT_STORAGE_DRIVER` | `fs` | `fs` (`apps/web/.data/uploads`) · `s3` (any S3-compatible bucket) |
| `NUXT_KNIT_STORAGE_DIR` | `.data/uploads` | Upload directory for `fs` |
| `NUXT_KNIT_STORAGE_MAX_SIZE` / `_ALLOWED_TYPES` | 10 MiB / images, PDF, text, CSV, zip | Upload limits (`type/*` wildcards work) |
| `NUXT_KNIT_STORAGE_S3_ENDPOINT` / `_REGION` / `_BUCKET` / `_ACCESS_KEY_ID` / `_SECRET_ACCESS_KEY` | — | S3 connection |

Each `NUXT_*` variable maps to a `runtimeConfig` key defined by `@knit-framework/core` (`NUXT_KNIT_CACHE_TTL` → `runtimeConfig.knit.cache.ttl`, `NUXT_KNIT_DATA_DIR` → `runtimeConfig.knit.dataDir`), so you can also set defaults in your app's `nuxt.config.ts`. All of Knit's own settings live under `runtimeConfig.knit`.

### Project settings

The CLI and the kernel read one block in the root `package.json`:

```json
"knit": { "app": "apps/web", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

### Branding

Admin title, logo and colors live in your app's `app/app.config.ts`; see [Admin → Branding](admin.md#branding).

Every variable is optional in development. `apps/web/.env.example` documents them all: `cp apps/web/.env.example apps/web/.env`.

Database backends (PGlite / Postgres via `DATABASE_URL`) are covered in [Models & data](models.md#databases).

## See also

- [Deployment](deployment.md)
- [Security](security.md)
