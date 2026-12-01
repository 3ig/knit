# Netlify

Netlify runs Knit as a serverless function, with the same limits as [Vercel](vercel.md): pages, the API, the admin and auth work with Postgres and S3; WebSockets, the in-process worker, scheduled tasks, the embedded database and local uploads don't.

## What works and what doesn't

| Works | Doesn't |
| --- | --- |
| Pages (SSR and prerendered), the REST API, the admin | WebSockets (`/api/_realtime/ws` answers 426); use SSE |
| Sign-in, sessions, permissions | The in-process task worker |
| Uploads with `NUXT_KNIT_STORAGE_DRIVER=s3` | Scheduled tasks: Nitro's timer doesn't run, and Knit has no endpoint for Netlify's scheduled functions to call |
| Tasks with the default `immediate` backend | The embedded database ([KNIT_E1213](../errors/KNIT_E1213.md)) |
| SSE, until the function reaches its time limit; the client reconnects | Uploads on the local disk (`fs`), and the `fs` cache |

## The config file

Copy [`netlify.toml`](files/netlify.toml) to the repository root:

```toml [netlify.toml]
[build]
  base = "apps/web"
  command = "pnpm build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "24"
  NITRO_PRESET = "netlify"
```

The build runs in `apps/web`. Nitro's `netlify` preset writes the static files to `apps/web/dist` and the server function to `apps/web/.netlify/functions-internal/server`, which Netlify picks up. Nitro also detects Netlify on its own; `NITRO_PRESET` makes the choice explicit.

## Settings

Set the same environment variables as on Vercel ([Settings](vercel.md#settings)): `DATABASE_URL` (a pooled URL) and `DATABASE_DIRECT_URL`, a small `NUXT_KNIT_DATABASE_POOL_MAX`, the auth secret and URL, `NUXT_KNIT_STORAGE_DRIVER=s3` with the `NUXT_KNIT_STORAGE_S3_*` settings, mail, and the two `*_TRUST_PROXY` settings.

## Migrations, the first admin and tasks

As on Vercel: run `pnpm manage migrate` and `pnpm manage createsuperuser` from your machine or CI against the direct URL, and for retries and cron run `pnpm manage worker` on an always-on machine with `NUXT_KNIT_TASKS_BACKEND=database` and `NUXT_KNIT_TASKS_SERVER_WORKER=never` ([Background tasks](vercel.md#background-tasks)).

### Verified

Not deployed to Netlify. Checked locally:

- `NITRO_PRESET=netlify pnpm --filter web build` succeeds and prints the serverless warning. It writes `apps/web/dist` (with `_headers` and `_redirects`) and one function, `apps/web/.netlify/functions-internal/server`, configured for every path (`/*`).
- `netlify.toml` parses as TOML. Its `base` and `publish` match where the build wrote its files; Netlify itself did not read it.
- The function, run with Node 24 in a container with a read-only file system, behind a small wrapper that turns Node requests into `Request` objects (not Netlify's runtime), against `postgres:17-alpine` and a local S3-compatible server: health 200, pages rendered, sign-in worked, the admin answered 200 when signed in, an upload landed in the bucket, SSE sent its `ready` event, and `/api/_realtime/ws` answered 426.

Not tested: Netlify's build, its pnpm workspace install, function time limits, and the CDN serving `dist`.

## See also

- [Deployment](index.md)
- [Vercel](vercel.md)
- [Postgres in production](../postgres.md)
- [KNIT_E1213](../errors/KNIT_E1213.md)
