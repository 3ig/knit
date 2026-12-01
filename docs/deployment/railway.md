# Railway

Railway builds the [Docker image](docker.md) from your repository. This page runs Knit with Railway Postgres, uploads on S3 (or a volume), and the task worker as a second service.

## Settings, not a config file

Railway is replacing its `railway.json` / `railway.toml` files (config as code) with a TypeScript file applied by the Railway CLI. New services can't use `railway.json` any more, and existing files stop being read on 2027-01-01. So this page sets everything in the service settings and variables, which works either way. The variables are in [`railway.env`](files/railway.env), ready to paste into a service's **Variables → Raw Editor**.

## Postgres

In your project, add a database: **New → Database → PostgreSQL**. Railway names the service `Postgres`; other services reference its URL as `${{Postgres.DATABASE_URL}}`. It has no pooler, so you don't need `DATABASE_DIRECT_URL`.

## The web service

1. **New → GitHub Repo**, and pick your repository.
2. **Variables → Raw Editor**: paste [`railway.env`](files/railway.env) and fill in the empty values:

   ```bash [railway.env]
   RAILWAY_DOCKERFILE_PATH=docker/Dockerfile
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   NUXT_BETTER_AUTH_SECRET=
   NUXT_BETTER_AUTH_URL=https://example.com
   NUXT_MAIL_URL=smtp://user:password@smtp.example.com:587
   NUXT_MAIL_FROM=Example <noreply@example.com>
   NUXT_KNIT_TASKS_BACKEND=database
   NUXT_KNIT_TASKS_SERVER_WORKER=never
   NUXT_KNIT_REALTIME_BACKEND=postgres
   NUXT_KNIT_STORAGE_DRIVER=s3
   NUXT_KNIT_STORAGE_S3_ENDPOINT=
   NUXT_KNIT_STORAGE_S3_REGION=
   NUXT_KNIT_STORAGE_S3_BUCKET=
   NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID=
   NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY=
   NUXT_KNIT_SECURITY_TRUST_PROXY=true
   NUXT_BETTER_AUTH_TRUST_PROXY=true
   ```

   `RAILWAY_DOCKERFILE_PATH` tells Railway where the Dockerfile is. Generate the secret with `openssl rand -base64 32`.
3. **Settings → Deploy → Healthcheck Path**: `/api/_knit/health`.
4. **Settings → Networking**: generate a domain, or add yours, and put it in `NUXT_BETTER_AUTH_URL`.

Railway sets `PORT`, and the server listens on it. Leave the start command empty: the image's command starts the server.

## Migrations

The image applies pending migrations when it starts (`NUXT_KNIT_AUTO_MIGRATE=always`). On Postgres that is safe with several replicas: they wait for each other on a lock, and each migration is applied once.

A pre-deploy command can't do it instead: Railway builds the image's final stage, which has the server but not the `manage` CLI, and doesn't let you pick the `tools` stage. If you'd rather migrate as a separate step, set `NUXT_KNIT_AUTO_MIGRATE=never` and run `pnpm manage migrate` from your machine or CI with the database's public URL (Railway shows it on the Postgres service).

## The worker service

Add a second service from the same repository, with the same variables except:

```bash
NUXT_KNIT_TASKS_SERVER_WORKER=always
```

It starts the same server, which gets no traffic (don't give it a domain) and processes the task queue and the cron schedule. The web service has `NUXT_KNIT_TASKS_SERVER_WORKER=never`. Railway's shared variables save you from keeping two copies in sync.

## Uploads: S3 or a volume

S3 (any S3-compatible service, such as AWS S3 or Cloudflare R2) works with any number of replicas and with the worker. Alternatively, attach a volume to the web service at `/data` and drop the S3 variables: the image keeps uploads in `/data/uploads`. With a volume:

- the service can't have more than one replica, and redeploys have a short downtime (Railway doesn't mount one volume in two deployments);
- the worker can't see the files;
- the image runs as the non-root `node` user, and the volume belongs to root: set `RAILWAY_RUN_UID=0` on the service.

The same volume can hold the embedded database instead of Postgres (leave `DATABASE_URL` out): then run one service only, with `NUXT_KNIT_TASKS_SERVER_WORKER=always`, and no worker service.

## First admin

Run `createsuperuser` from your machine against the database's public URL, in a checkout of your app:

```bash
DATABASE_URL='postgres://…' pnpm manage createsuperuser
```

### Verified

Not deployed to Railway. Railway builds the same Dockerfile, so the local Docker checks cover the image ([Docker](docker.md#verified)). Also checked locally, with the default `runtime` image against `postgres:17-alpine`:

- A web container (`NUXT_KNIT_TASKS_SERVER_WORKER=never`) and a worker container (`always`) started together on an empty database: the web container applied the migrations, the worker started without errors, and health returned 200.
- A task queued with `pnpm manage runtask --enqueue` was processed by the worker container, not the web one.
- `railway.env` uses Railway's documented `RAILWAY_DOCKERFILE_PATH` variable and its `${{Service.VARIABLE}}` reference syntax; the Raw Editor import itself was not tried.

Not tested: Railway's build, healthcheck, proxy, Postgres, buckets and volumes.

## See also

- [Deployment checklist](index.md#checklist)
- [Docker](docker.md)
- [Postgres in production](../postgres.md)
- [Railway docs](https://docs.railway.com/)
