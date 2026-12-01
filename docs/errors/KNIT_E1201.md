# KNIT_E1201: The embedded database is in use by another process

Another process has the embedded database (PGlite) open, and PGlite allows only one at a time.

## What you see

```text
PGlite database at "/Users/me/code/my-shop/apps/web/.data/pglite" is in use by process 48213. PGlite is single-process: stop the dev server (or other `manage` command) and retry.
```

Or a warning from `pnpm manage check`:

```text
Database checks skipped: another process is using the database
  → Stop it (or start `pnpm dev`, which `manage` can talk to) to run them.
```

## Why

Without `DATABASE_URL`, Knit uses PGlite, an embedded Postgres stored in `apps/web/.data/pglite` (or `NUXT_KNIT_DATA_DIR`). PGlite has no locking of its own, and two processes writing the same folder would corrupt it. So whoever opens it first writes its process id to `pglite.lock` next to the folder, and every other process stops with this error while that process is alive.

Usually the holder is `pnpm dev`. `migrate`, `showmigrations`, `removemigration` and `check` don't need it stopped: they ask the running dev server to do the work. Other commands that open the database (`shell`, `dbshell`, `createsuperuser`, `loaddata`, `seed`, `inspectdb`…) do.

## How to fix it

- Stop `pnpm dev` (or the other `pnpm manage` command, such as an open `shell`) and run your command again.
- If you don't know what holds it, the message names the process id:

```bash
ps -p 48213
```

- To run several processes at once, use a Postgres server instead of PGlite. Postgres has no lock file:

```bash
DATABASE_URL=postgres://knit:secret@localhost:5432/knit pnpm dev
```

A lock left by a process that has exited is ignored, so you never need to delete `pglite.lock` by hand.

## See also

- [Models & data: Databases](../models.md#databases)
- [Development: switching between PGlite and Postgres](../development.md#switching-between-pglite-and-postgres)
- [All error codes](index.md)
