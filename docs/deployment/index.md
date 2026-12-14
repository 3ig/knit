# Deployment

From `pnpm build` (or a Docker image) to a production server. Run `pnpm manage check --deploy` against your production environment before going live: it fails on every setting below that is unsafe or missing.

## What Knit needs from a host

Knit is a long-running Node server. Out of the box, one process does all of this:

- **Serves pages and the API** on `PORT` (default 3000) and `HOST`.
- **Runs background tasks** in the same process (`NUXT_KNIT_TASKS_BACKEND=database` with `NUXT_KNIT_TASKS_SERVER_WORKER`), or in a separate `pnpm manage worker`.
- **Runs scheduled tasks**: a timer inside the server checks the cron schedule every minute.
- **Keeps realtime connections open**: WebSockets and Server-Sent Events, with the message broker and the SSE replay history in memory.
- **Writes to disk**: the embedded database (`NUXT_KNIT_DATA_DIR`), uploads (`NUXT_KNIT_STORAGE_DIR`) and the `fs` cache.

So the best host gives you a process that keeps running and a disk that survives restarts. Every piece has a replacement for hosts that don't: Postgres instead of the embedded database ([Postgres in production](../postgres.md)), S3 instead of the upload folder, a separate worker, and the `postgres` realtime backend for several instances. Without `DATABASE_URL`, a host without a writable disk fails at startup with [KNIT_E1213](../errors/KNIT_E1213.md). Building for a serverless preset (`NITRO_PRESET=vercel`, `netlify`, `cloudflare-…`) prints a warning.

## Hosts

| Host | Support | How |
| --- | --- | --- |
| [Docker](docker.md) | Full | The production image, alone with the embedded database or with Postgres in Docker Compose |
| [VPS](vps.md) | Full | Node, systemd and Caddy on your own server |
| [Fly.io](fly.md) | Full | The Docker image, Postgres, a release command and a worker process |
| [Railway](railway.md) | Full | The Docker image, Railway Postgres and a worker service |
| [Render](render.md) | Full | A Blueprint with the Docker image, Render Postgres and a background worker |
| [Vercel](vercel.md) | With limits | Serverless functions: pages, API, admin and auth work with Postgres and S3; no WebSockets, worker or scheduled tasks |
| [Netlify](netlify.md) | With limits | Same limits as Vercel |
| [Cloudflare](cloudflare.md) | Not supported | Workers have no Node file system, no long-running process, and the build fails today |

Each page says what was checked locally and what was not tested on the real host.

## Checklist

Work through it in order: pick a host from the table above and follow its page, using these steps for the settings.

1. **Secrets and URL.** Set `NUXT_BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `NUXT_BETTER_AUTH_URL=https://your.domain`. Email links, sitemaps and the CSRF guard use the URL.
2. **Database.** For one server process, the embedded PGlite database works; back up `NUXT_KNIT_DATA_DIR`. For more than one process (several app instances, or a separate task worker), or a host without a persistent disk, use Postgres: `DATABASE_URL=postgres://…`. PGlite allows only one process at a time. Behind a transaction pooler, also set `DATABASE_DIRECT_URL` to a direct connection. [Postgres in production](../postgres.md) covers the move, pooling and backups.
3. **Migrations.** The build carries its migrations, so the server can apply them itself with `NUXT_KNIT_AUTO_MIGRATE=always` (the Docker image does). Or run `pnpm manage migrate` as a release step before starting the new version. On Postgres, migrating holds a lock: instances starting together, or the server and `manage migrate`, apply each migration once.
4. **First admin, and who else may sign up.** The `/admin/setup` wizard is off in production. Run `KNIT_SUPERUSER_PASSWORD=… pnpm manage createsuperuser --no-input --email you@example.com`. Then decide on sign-up: `knit.accounts.allowSignup` in `apps/web/app/app.config.ts` lets anyone create an account (email, social and OpenID Connect sign-up). Leave it `false` unless signed-in visitors have something to use ([Sign-up](../auth.md#sign-up)); you can still add people with **Add user** in the admin.
5. **Email.** Set `NUXT_MAIL_URL=smtp://…` (and `NUXT_MAIL_FROM`). The console mailer would swallow password resets.
6. **Tasks.** Use `NUXT_KNIT_TASKS_BACKEND=database` for retries and cron. With PGlite, the web server runs the queue itself. With Postgres you can run a separate `pnpm manage worker` process and set `NUXT_KNIT_TASKS_SERVER_WORKER=never` on the web servers. Every process runs the cron schedule, and each scheduled run is claimed in `knit_task_schedule`, so it runs once however many instances you have. Set `NUXT_KNIT_TASKS_STALE_AFTER` above your longest task.
7. **Files and cache.** Local uploads live in `.data/uploads`; back them up, or use S3 (`NUXT_KNIT_STORAGE_DRIVER=s3`). For several instances, use a shared cache (`NUXT_KNIT_CACHE_DRIVER=redis`) and the `postgres` realtime backend ([Running several instances](../postgres.md#running-several-instances)).
8. **Logs.** Production writes one JSON object per line to stdout (`NUXT_KNIT_LOG_FORMAT=json`); point your log shipper at it. Proxies that set `X-Request-Id` get matching request ids.
9. **Reverse proxy.** Behind a TLS-terminating proxy, set `NUXT_KNIT_SECURITY_TRUST_PROXY=true` (HTTPS detection, HSTS) and `NUXT_BETTER_AUTH_TRUST_PROXY=true` (client IPs for rate limiting; without it, every anonymous visitor shares one [rate limit](../security.md#rate-limiting)).
10. **Health check.** Point your host's health check at `GET /api/_knit/health`: 200 `{ "ok": true }` while the database answers, 503 otherwise.
11. **Verify.** With the production environment variables set, `pnpm manage check --deploy` passes with no errors. After the deploy, `curl https://your.domain/api/_knit/health` returns `{ "ok": true }`, and you can sign in at `/admin` as the admin from step 4.

Every setting is in [Configuration](../configuration.md).

## Build and run

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm manage migrate
node apps/web/.output/server/index.mjs     # listens on PORT (default 3000)
```

`apps/web/.output` is self-contained, migrations included. You can copy it anywhere: relative data paths (`.data/pglite`, `.data/uploads`, `.data/cache`) resolve against the folder that contains `.output` when you start it as `node <folder>/.output/server/index.mjs`, and against the working directory otherwise. Set absolute paths (`NUXT_KNIT_DATA_DIR`, `NUXT_KNIT_STORAGE_DIR`, `NUXT_KNIT_CACHE_BASE`) to be explicit.

`pnpm manage` commands need the repository (the CLI reads your schemas and migrations). On a server, keep a checkout next to the build. In Docker, the image's `tools` target has the CLI ([`manage` commands in production](docker.md#manage-commands-in-production)).

## Docker

The production image, the Compose file for Knit with Postgres, and running `manage` commands in containers are on their own page: [Docker](docker.md). Fly.io, Railway and Render build the same image.

## See also

- [Postgres in production](../postgres.md)
- [Configuration](../configuration.md)
- [Security](../security.md)
- [Background tasks](../tasks.md)
