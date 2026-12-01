# Deployment

From `pnpm build` (or a Docker image) to a production server. Run `pnpm manage check --deploy` against your production environment before going live: it fails on every setting below that is unsafe or missing.

## Checklist

1. **Secrets and URL.** Set `NUXT_BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `NUXT_BETTER_AUTH_URL=https://your.domain`. Email links, sitemaps and the CSRF guard use the URL.
2. **Database.** For one server process, the embedded PGlite database works; back up `NUXT_FRAMEWORK_DATA_DIR`. For more than one process (several app instances, or a separate task worker), use Postgres: `DATABASE_URL=postgres://…`. PGlite allows only one process at a time.
3. **Migrations.** The build carries its migrations, so the server can apply them itself with `NUXT_FRAMEWORK_AUTO_MIGRATE=always` (the Docker image does). Or run `pnpm manage migrate` as a release step before starting the new version. On Postgres, migrating holds a lock: instances starting together, or the server and `manage migrate`, apply each migration once.
4. **First admin.** The `/admin/setup` wizard is off in production. Run `FRAMEWORK_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --noinput --email you@example.com`.
5. **Email.** Set `NUXT_MAIL_URL=smtp://…` (and `NUXT_MAIL_FROM`). The console mailer would swallow password resets.
6. **Tasks.** Use `NUXT_KNIT_TASKS_BACKEND=database` for retries and cron. With PGlite, the web server runs the queue itself. With Postgres you can run a separate `pnpm manage worker` process and set `NUXT_KNIT_TASKS_SERVER_WORKER=never` on the web servers. Every process runs the cron schedule, and each scheduled run is claimed in `knit_task_schedule`, so it runs once however many instances you have.
7. **Files and cache.** Local uploads live in `.data/uploads`; back them up, or use S3 (`NUXT_KNIT_STORAGE_DRIVER=s3`). For several instances, use a shared cache (`NUXT_KNIT_CACHE_DRIVER=redis`) and the `postgres` realtime backend.
8. **Logs.** Production writes one JSON object per line to stdout (`NUXT_KNIT_LOG_FORMAT=json`); point your log shipper at it. Proxies that set `X-Request-Id` get matching request ids.
9. **Reverse proxy.** Behind a TLS-terminating proxy, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true` (HTTPS detection, HSTS) and `NUXT_BETTER_AUTH_TRUST_PROXY=true` (client IPs for rate limiting).

## Build and run

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm manage migrate
node apps/web/.output/server/index.mjs     # listens on PORT (default 3000)
```

`apps/web/.output` is self-contained, migrations included. You can copy it anywhere: relative data paths (`.data/pglite`, `.data/uploads`, `.data/cache`) resolve against the folder that contains `.output` when you start it as `node <folder>/.output/server/index.mjs`, and against the working directory otherwise. Set absolute paths (`NUXT_FRAMEWORK_DATA_DIR`, `NUXT_KNIT_STORAGE_DIR`, `NUXT_KNIT_CACHE_BASE`) to be explicit. `pnpm manage` commands need the repository (the CLI reads your schemas and migrations).

## Docker

Everything Docker lives in [`docker/`](../docker). The production image ([`docker/Dockerfile`](../docker/Dockerfile)) is a multi-stage build: it installs with pnpm, builds the server, and ships only the self-contained `.output` (about 400 MB, on `node:24-slim`). It:

- runs as the non-root `node` user on port 3000, with a `HEALTHCHECK` on `/api/_framework/health` (200 `{ "ok": true }` while the database answers, 503 otherwise; database version, layers and tables are shown only to signed-in staff and in development);
- applies pending migrations on start (`NUXT_FRAMEWORK_AUTO_MIGRATE=always`; replicas on Postgres take turns);
- keeps the embedded database, uploads and file cache in the `/data` volume;
- logs JSON to stdout.

### Single container (embedded PGlite)

```bash
docker build -f docker/Dockerfile -t knit .
docker run -d --name knit -p 3000:3000 -v knit-data:/data \
  -e NUXT_BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e NUXT_BETTER_AUTH_URL=https://example.com \
  knit
```

For the first admin, start it once with `-e NUXT_FRAMEWORK_ALLOW_SETUP=always`, create the account at `/admin/setup`, then restart without it (the wizard also turns itself off once an admin exists). PGlite means one container; for more, use Postgres.

### Knit + Postgres with Docker Compose

```bash
cp docker/.env.production.example docker/.env.production   # fill in the secrets
docker compose -f docker/docker-compose.prod.yml --env-file docker/.env.production up -d --build
```

[`docker/docker-compose.prod.yml`](../docker/docker-compose.prod.yml) runs the app and Postgres 17 with persistent volumes and restarts. Put your TLS-terminating proxy (Caddy, nginx, Traefik…) in front of port 3000 and keep the `*_TRUST_PROXY` settings on.

### `manage` commands in production

The `tools` target is the full workspace with the CLI. Run it on the same network as the database:

```bash
docker build -f docker/Dockerfile -t knit-tools --target tools .
docker run --rm -it --network knit-prod_default \
  -e DATABASE_URL=postgres://knit:<password>@postgres:5432/knit \
  knit-tools pnpm manage createsuperuser
```

Use it the same way for `migrate` (if you set `NUXT_FRAMEWORK_AUTO_MIGRATE=never` and migrate as a release step), `dumpdata`, `changepassword` or `check --deploy`.

## See also

- [Configuration](configuration.md)
- [Security](security.md)
- [Background tasks](tasks.md)
