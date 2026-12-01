# Vercel

Vercel runs Knit as serverless functions: each request may start a fresh process, which stops when the response is done, and nothing on its disk survives. Pages, the API, the admin and auth work, with Postgres and S3. The parts of Knit that need a long-running process or a disk don't.

## What works and what doesn't

| Works | Doesn't |
| --- | --- |
| Pages (SSR and prerendered), the REST API, the admin | WebSockets (`/api/_realtime/ws` answers 426); use SSE |
| Sign-in, sessions, permissions | The in-process task worker: nothing keeps polling the queue |
| Uploads with `NUXT_KNIT_STORAGE_DRIVER=s3` | Scheduled tasks: Nitro's timer doesn't run, and Vercel's cron has no Knit endpoint to call |
| Tasks with the default `immediate` backend (they run during the request) | The embedded database: no persistent disk ([KNIT_E1213](../errors/KNIT_E1213.md)) |
| SSE, until the function reaches its time limit; the client reconnects | Uploads on the local disk (`fs`), and the `fs` cache |

For WebSockets, background work and cron, use a host from the [full-support list](index.md#hosts).

## Settings

Set these in the project's environment variables:

```bash
DATABASE_URL=postgres://…            # your provider's pooled URL
DATABASE_DIRECT_URL=postgres://…     # the direct URL, for migrations
NUXT_KNIT_DATABASE_POOL_MAX=2        # many small processes: keep each pool small
NUXT_BETTER_AUTH_SECRET=…            # openssl rand -base64 32
NUXT_BETTER_AUTH_URL=https://your-app.vercel.app
NUXT_KNIT_STORAGE_DRIVER=s3
NUXT_KNIT_STORAGE_S3_ENDPOINT=…
NUXT_KNIT_STORAGE_S3_REGION=…
NUXT_KNIT_STORAGE_S3_BUCKET=…
NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID=…
NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY=…
NUXT_KNIT_SECURITY_TRUST_PROXY=true
NUXT_BETTER_AUTH_TRUST_PROXY=true
NUXT_MAIL_URL=smtp://…
```

- **Postgres through a pooler.** Every function instance opens its own connections. Use the provider's pooled URL (Neon, Supabase and others have one) and the direct URL as `DATABASE_DIRECT_URL` ([Connection pooling](../postgres.md#connection-pooling)).
- **Shared state.** Each instance has its own memory. For `cached()` across requests use `NUXT_KNIT_CACHE_DRIVER=redis`; for realtime messages between instances, `NUXT_KNIT_REALTIME_BACKEND=postgres`.

## Project setup

Import the repository in Vercel and set the project's **Root Directory** to `apps/web`. Vercel detects Nuxt and builds with Nitro's `vercel` preset; the build prints Knit's serverless warning, which lists the settings above. Pick Node.js 24 in the project settings: the functions' runtime follows the Node version of the build.

## Migrations and the first admin

Run migrations before a deploy goes live, from your machine or CI, in a checkout of the app:

```bash
DATABASE_URL="$DATABASE_DIRECT_URL" pnpm manage migrate
DATABASE_URL="$DATABASE_DIRECT_URL" pnpm manage createsuperuser
```

`NUXT_KNIT_AUTO_MIGRATE=always` also works (each cold start checks, and the lock makes the first one apply them), but it slows down cold starts.

## Background tasks

The default `immediate` backend runs a task inside the request that enqueues it, so it adds to that response's time and gets no retries. For retries and cron, set `NUXT_KNIT_TASKS_BACKEND=database` and `NUXT_KNIT_TASKS_SERVER_WORKER=never`, and run `pnpm manage worker` on an always-on machine with the same `DATABASE_URL`: a small VPS, a [Fly.io](fly.md) Machine, or the `tools` [Docker](docker.md#manage-commands-in-production) image anywhere. The worker processes the queue and runs the cron schedule.

### Verified

Not deployed to Vercel. Checked locally:

- `NITRO_PRESET=vercel pnpm --filter web build` succeeds and prints the serverless warning. The output (`apps/web/.vercel/output`) has one Node function that serves every route, the static assets, and no cron jobs in `config.json`. Its runtime was `nodejs26.x` because the build ran on Node 26, hence the advice to build on Node 24.
- The function, run with Node 24 in a container with a read-only file system, behind a small `http.createServer` wrapper (not Vercel's runtime), against `postgres:17-alpine` and a local S3-compatible server (SeaweedFS; the MinIO image wasn't available): health 200, the home page, `/blog` and `/accounts/login` rendered, sign-in worked, the admin answered 200 when signed in, an upload landed in the bucket, SSE sent its `ready` event, and `/api/_realtime/ws` answered 426.
- Without `DATABASE_URL`, the same function failed with KNIT_E1213 (the health check answered 500).

Not tested: Vercel's build and project settings, its function time limits on SSE, and the pooled connections of a real provider.

## See also

- [Deployment](index.md)
- [Netlify](netlify.md): the same limits
- [Postgres in production](../postgres.md)
- [KNIT_E1213](../errors/KNIT_E1213.md)
