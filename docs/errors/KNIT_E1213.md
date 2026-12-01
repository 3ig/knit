# KNIT_E1213: The embedded database can't write its files

The embedded database (PGlite) needs a folder it can write to, and the server couldn't create or write it.

## What you see

```text
The embedded database can't write to "/var/task/apps/web/.data/pglite" (EROFS). On a host without a persistent, writable disk (serverless functions, read-only containers), set DATABASE_URL to a Postgres server; otherwise point NUXT_KNIT_DATA_DIR at a writable volume.
```

## Why

Without `DATABASE_URL`, Knit stores its database in `NUXT_KNIT_DATA_DIR` (default `.data/pglite` in the app folder) and writes a lock file next to it. The folder is created at startup. That fails when:

- the host has no writable disk: serverless functions (Vercel, Netlify, AWS Lambda) and edge runtimes;
- the container's file system is read-only, or the process runs as a user that can't write to the app folder;
- `NUXT_KNIT_DATA_DIR` points into a folder that doesn't exist and can't be created.

Even where a serverless host lets you write to `/tmp`, the files disappear between invocations, so the embedded database is never the right choice there.

## How to fix it

On a serverless host, use Postgres:

```bash
DATABASE_URL=postgres://user:password@db.example.com:5432/knit
```

On a server or container, give the database a writable, persistent volume:

```bash
NUXT_KNIT_DATA_DIR=/data/pglite
```

The Docker image does this already (a volume at `/data`). Make sure the folder belongs to the user the server runs as (`node` in the Docker image).

## See also

- [Deployment](../deployment/index.md)
- [Postgres in production](../postgres.md)
- [Configuration](../configuration.md#database)
- [All error codes](index.md)
