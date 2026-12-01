# Cloudflare

Knit does not run on Cloudflare Workers or Pages. The build fails, and the server relies on things Workers don't have.

## Why not

- **The build fails.** `NITRO_PRESET=cloudflare-module pnpm --filter web build` stops with `Cannot resolve "pg-native" … and externals are not allowed!`: the Postgres driver (`pg`) has an optional native module, and a Worker bundle can't leave anything out.
- **No Node file system.** The embedded database (PGlite) keeps its files and a lock file on disk, and `fs` uploads and the `fs` cache write to folders. A Worker has no disk.
- **Postgres over TCP.** Knit talks to Postgres with node-postgres over a TCP socket from a Node process. Workers have their own socket API, and Knit is not built or tested against it.
- **No long-running process.** The task worker polls the queue, Nitro's timer runs the cron schedule, and the realtime broker and SSE history live in memory. A Worker handles one request and stops.
- **WebSockets** in Knit go through Nitro's Node WebSocket support; on Workers they would need Durable Objects.

## What would have to change

For Knit to run there, it would need: the `pg-native` import aliased away in the build; a database driver that works in Workers (Postgres through Cloudflare's sockets or Hyperdrive, or another database); storage that never touches `fs` (R2 works today through the S3 driver); the cache on a Workers store; realtime on Durable Objects; and tasks on Cron Triggers and Queues instead of a polling worker. None of this exists yet.

## What you can use

You can use Cloudflare in front of a supported host: as the DNS and proxy in front of a [VPS](vps.md) or any other host (keep the `*_TRUST_PROXY` settings on), and R2 for uploads from any host, through the S3 driver:

```bash
NUXT_KNIT_STORAGE_DRIVER=s3
NUXT_KNIT_STORAGE_S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
NUXT_KNIT_STORAGE_S3_REGION=auto
NUXT_KNIT_STORAGE_S3_BUCKET=…
NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID=…
NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY=…
```

### Verified

Run locally: `NITRO_PRESET=cloudflare-module pnpm --filter web build` printed Knit's serverless warning and then failed on `pg-native`, as quoted above. Nothing was deployed to Cloudflare, and R2 was not tested (the S3 driver was tested against a local S3-compatible server, see [Vercel](vercel.md#verified)).

## See also

- [Deployment](index.md)
- [Vercel](vercel.md) and [Netlify](netlify.md): serverless hosts that work, with limits
- [Files & uploads](../files.md)
