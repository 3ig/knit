# Fly.io

Fly builds the [Docker image](docker.md) and runs it on Machines. This page runs Knit with Postgres, uploads on S3, migrations as a release command, and the task worker as a second process group.

## The config file

Copy [`fly.toml`](files/fly.toml) to the repository root and change `app` and `primary_region`:

```toml [fly.toml]
app = "my-knit-app"
primary_region = "fra"

[build]
  dockerfile = "docker/Dockerfile"
  build-target = "tools"

[deploy]
  release_command = "pnpm manage migrate"

[env]
  NODE_ENV = "production"
  HOST = "0.0.0.0"
  PORT = "3000"
  NUXT_KNIT_AUTO_MIGRATE = "never"
  NUXT_KNIT_TASKS_BACKEND = "database"
  NUXT_KNIT_TASKS_SERVER_WORKER = "never"
  NUXT_KNIT_REALTIME_BACKEND = "postgres"
  NUXT_KNIT_STORAGE_DRIVER = "s3"
  NUXT_KNIT_SECURITY_TRUST_PROXY = "true"
  NUXT_BETTER_AUTH_TRUST_PROXY = "true"

[processes]
  app = "node apps/web/.output/server/index.mjs"
  worker = "pnpm manage worker"

[http_service]
  internal_port = 3000
  force_https = true
  auto_stop_machines = "off"
  min_machines_running = 1
  processes = ["app"]

  [[http_service.checks]]
    grace_period = "20s"
    interval = "30s"
    method = "GET"
    path = "/api/_knit/health"
    timeout = "5s"
```

- **`build-target = "tools"`** builds the image's `tools` stage: the built server plus the `manage` CLI. The release command and the worker need the CLI; the default `runtime` stage has only the server. The `tools` image is larger (about 1.9 GB against 400 MB) and runs as root.
- **`release_command`** runs `pnpm manage migrate` in a temporary Machine before the new version starts. If it fails, the deploy stops and the old version keeps running.
- **`[processes]`** gives you two process groups from one image: `app` serves HTTP, `worker` processes the task queue and runs the cron schedule. Only `app` is behind `[http_service]`.
- **`auto_stop_machines = "off"`** keeps the app running: open SSE and WebSocket connections and the in-process timer need it. With the worker separate, you can turn it on if you accept that realtime connections drop when a Machine stops.
- **`NUXT_KNIT_REALTIME_BACKEND=postgres`** delivers realtime messages to every `app` Machine, including those published by the worker.

## Postgres

Use Fly Managed Postgres or any provider, and set the connection string as a secret. If the provider gives you a pooled URL, add the direct one as well ([Managed providers](../postgres.md#managed-providers)):

```bash
fly secrets set DATABASE_URL='postgres://…'
# behind a pooler:
fly secrets set DATABASE_DIRECT_URL='postgres://…'
```

## Uploads on S3

Machines get a fresh file system on every deploy, so uploads go to S3: Tigris (`fly storage create`), or any S3-compatible service. Knit reads its own variable names, so copy the endpoint, bucket and keys the command prints into them:

```bash
fly secrets set \
  NUXT_KNIT_STORAGE_S3_ENDPOINT=https://fly.storage.tigris.dev \
  NUXT_KNIT_STORAGE_S3_REGION=auto \
  NUXT_KNIT_STORAGE_S3_BUCKET=… \
  NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID=… \
  NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY=…
```

## Secrets and first deploy

```bash
fly launch --no-deploy            # creates the app; keep the fly.toml above
fly secrets set NUXT_BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  NUXT_BETTER_AUTH_URL=https://my-knit-app.fly.dev \
  NUXT_MAIL_URL='smtp://…' NUXT_MAIL_FROM='Acme <hello@example.com>'
fly deploy
fly ssh console                   # then run: pnpm manage createsuperuser
```

`fly scale count app=2 worker=1` runs more app Machines. With more than one, also set `NUXT_KNIT_CACHE_DRIVER=redis` and `NUXT_KNIT_CACHE_URL` if you use the cache ([Running several instances](../postgres.md#running-several-instances)).

## With the embedded database instead

For a single Machine without Postgres, mount a volume at `/data` and use the default `runtime` stage:

```toml
[build]
  dockerfile = "docker/Dockerfile"

[[mounts]]
  source = "knit_data"
  destination = "/data"
```

Remove `[deploy]` (the release Machine has no volume, so it can't reach the database; the image applies migrations at startup instead), remove `[processes]` and the `processes` line, and drop the Postgres, worker and S3 settings from `[env]`. A volume belongs to one Machine: keep the app at one Machine (`fly scale count 1`), and back the volume up with Fly's snapshots.

### Verified

Not deployed to Fly. Checked locally:

- `fly.toml` parses as TOML, and its fields match Fly's configuration reference (`build-target`, `release_command`, `[processes]`, `[http_service]` and its `checks`).
- The image builds with `--target tools`. On a Docker network with `postgres:17-alpine`, the three commands from the file ran from it: `pnpm manage migrate` (applied the migrations), `node apps/web/.output/server/index.mjs` with the `[env]` settings (health 200, pages rendered), and `pnpm manage worker` (processed a task queued with `pnpm manage runtask --enqueue`).
- S3 storage was tested with the serverless builds against a local S3-compatible server ([Vercel](vercel.md#verified)), not with Tigris.

Not tested: `fly launch`, `fly deploy`, the release Machine, Fly's proxy and health checks, Tigris, and the volume variant.

## See also

- [Deployment checklist](index.md#checklist)
- [Docker](docker.md)
- [Postgres in production](../postgres.md)
- [Fly.io configuration reference](https://fly.io/docs/reference/configuration/)
