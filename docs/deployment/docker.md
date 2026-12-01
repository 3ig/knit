# Docker

Everything Docker lives in [`docker/`](../../docker). The production image ([`docker/Dockerfile`](../../docker/Dockerfile)) is a multi-stage build: it installs with pnpm, builds the server, and ships only the self-contained `.output` (about 400 MB, on `node:24-slim`). It:

- runs as the non-root `node` user on port 3000, with a `HEALTHCHECK` on `/api/_knit/health` (200 `{ "ok": true }` while the database answers, 503 otherwise; database version, layers and tables are shown only to signed-in staff and in development);
- applies pending migrations on start (`NUXT_KNIT_AUTO_MIGRATE=always`; replicas on Postgres take turns);
- keeps the embedded database, uploads and file cache in the `/data` volume;
- logs JSON to stdout.

Build it from the repository root, the build context:

```bash
docker build -f docker/Dockerfile -t knit .
```

## Single container (embedded PGlite)

```bash
docker run -d --name knit -p 3000:3000 -v knit-data:/data \
  -e NUXT_BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e NUXT_BETTER_AUTH_URL=https://example.com \
  knit
```

For the first admin, start it once with `-e NUXT_KNIT_ALLOW_SETUP=always`, create the account at `/admin/setup`, then restart without it (the wizard also turns itself off once an admin exists). PGlite means one container; for more, use Postgres.

Back up the `knit-data` volume while the container is stopped: it holds the database (`/data/pglite`) and uploads (`/data/uploads`).

## Knit + Postgres with Docker Compose

```bash
cp docker/.env.production.example docker/.env.production   # fill in the secrets
docker compose -f docker/docker-compose.prod.yml --env-file docker/.env.production up -d --build
```

[`docker/docker-compose.prod.yml`](../../docker/docker-compose.prod.yml) runs the app and Postgres 17 with persistent volumes and restarts. The app waits for Postgres to be healthy, then applies migrations as it starts. Put your TLS-terminating proxy (Caddy, nginx, Traefik…) in front of port 3000 and keep the `*_TRUST_PROXY` settings on. Change the published port with `KNIT_APP_PORT` in the env file.

The template runs tasks in the server (`NUXT_KNIT_TASKS_BACKEND=database`). With Postgres you can add a worker container from the `tools` image below (`pnpm manage worker`) and set `NUXT_KNIT_TASKS_SERVER_WORKER=never` on the app.

## `manage` commands in production

The `tools` target is the full workspace with the CLI. Run it on the same network as the database (Compose names it `<project>_default`; the project is `knit-prod`):

```bash
docker build -f docker/Dockerfile -t knit-tools --target tools .
docker run --rm -it --network knit-prod_default \
  -e DATABASE_URL=postgres://knit:<password>@postgres:5432/knit \
  knit-tools pnpm manage createsuperuser
```

Use it the same way for `migrate` (if you set `NUXT_KNIT_AUTO_MIGRATE=never` and migrate as a release step), `worker`, `dumpdata`, `changepassword` or `check --deploy`. Pass the app's environment too (`--env-file docker/.env.production`) so `check --deploy` sees the real settings.

The `tools` image also contains the built server: `node apps/web/.output/server/index.mjs` starts it. [Fly.io](fly.md) uses that to run the server, the worker and the release command from one image.

### Verified

Run locally with Docker 29 on macOS (arm64), not on a production server:

- `docker build -f docker/Dockerfile .` and `--target tools` both build (about 400 MB and 1.9 GB).
- A single container with a named volume at `/data`: `/api/_knit/health` returned 200 `{"ok":true}`, Docker reported the container `healthy`, it applied the migrations on first start, ran the example's scheduled task, and kept its data across `docker restart`.
- `docker compose -p <name> -f docker/docker-compose.prod.yml --env-file docker/.env.production up -d --build` with a filled-in env file: both containers healthy, migrations applied, health 200.
- From the `tools` image on the Compose network: `pnpm manage migrate`, `createsuperuser --no-input`, `runtask --enqueue`, `worker` (processed the queued task) and `check --deploy` (it failed, as it should, on the `http://` test URL and the missing mail settings).

## See also

- [Deployment checklist](index.md#checklist)
- [Postgres in production](../postgres.md)
- [Fly.io](fly.md), [Railway](railway.md), [Render](render.md): hosts that build this image
- [Development environment](../development.md): the development Compose file
