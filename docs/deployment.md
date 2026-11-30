# Deployment

From `pnpm build` to a production server. Run `pnpm manage check --deploy` against your production environment before going live: it fails on every setting below that is unsafe or missing.

## Checklist

1. **Secrets and URL.** Set `NUXT_BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `NUXT_BETTER_AUTH_URL=https://your.domain`. Email links, sitemaps and the CSRF guard use the URL.
2. **Database.** For one server process, the embedded PGlite database works; back up `NUXT_FRAMEWORK_DATA_DIR`. For more than one process (several app instances, or a separate task worker), use Postgres: `DATABASE_URL=postgres://…`. PGlite allows only one process at a time.
3. **Migrations.** Production doesn't auto-migrate unless `NUXT_FRAMEWORK_AUTO_MIGRATE=always`. Run `pnpm manage migrate` as a release step before starting the new version.
4. **First admin.** The `/admin/setup` wizard is off in production. Run `FRAMEWORK_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --noinput --email you@example.com`.
5. **Email.** Set `NUXT_MAIL_URL=smtp://…` (and `NUXT_MAIL_FROM`). The console mailer would swallow password resets.
6. **Tasks.** Use `NUXT_KNIT_TASKS_BACKEND=database` for retries and cron. With PGlite, the web server runs the queue itself. With Postgres you can run a separate `pnpm manage worker` process and set `NUXT_KNIT_TASKS_SERVER_WORKER=never` on the web servers.
7. **Files and cache.** Local uploads live in `.data/uploads`; back them up, or use S3 (`NUXT_KNIT_STORAGE_DRIVER=s3`). For several instances, use a shared cache (`NUXT_KNIT_CACHE_DRIVER=redis`).
8. **Logs.** Production writes one JSON object per line to stdout (`NUXT_KNIT_LOG_FORMAT=json`); point your log shipper at it. Proxies that set `X-Request-Id` get matching request ids.
9. **Reverse proxy.** Behind a TLS-terminating proxy, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true` (HTTPS detection, HSTS) and `NUXT_BETTER_AUTH_TRUST_PROXY=true` (client IPs for rate limiting).

## Build and run

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm manage migrate
node apps/web/.output/server/index.mjs     # listens on PORT (default 3000)
```

`apps/web/.output` is self-contained. You can copy it to the server, but `pnpm manage` commands need the repository (the CLI reads your schemas and migrations).

## See also

- [Configuration](configuration.md)
- [Security](security.md)
- [Background tasks](tasks.md)
