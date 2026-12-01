# Postgres in production

Knit starts on an embedded database (PGlite) so a new project needs nothing installed. This guide is the path from there to a production Postgres server: when to switch, how to connect through a pooler, how to migrate without downtime, and how to back up and restore.

## When the embedded database is enough

PGlite is real Postgres compiled to WebAssembly, running inside the server process. It is fine in production for one server process with a disk that survives restarts: a small site, an internal tool, a prototype on a VPS. It stops being enough when you need:

- **More than one process.** PGlite allows one process at a time (Knit keeps a lock file next to the data directory). Several app instances, or a separate `pnpm manage worker`, need Postgres.
- **A host without a persistent disk** (most container platforms and all serverless hosts).
- **Managed backups, replicas or point-in-time recovery.**

`pnpm manage check --deploy` warns while production still uses the embedded database.

## Moving from PGlite to Postgres

```bash
# 1. Export the data while the app still runs on PGlite (stop the dev server first)
pnpm -s manage dumpdata -o data.json

# 2. Point the project at Postgres and create the tables
export DATABASE_URL=postgres://knit:secret@db.example.com:5432/knit
pnpm manage migrate

# 3. Load the data
pnpm manage loaddata data.json
```

`dumpdata` exports the rows of every table in your schema (Knit's own included: users, groups, permissions, history). It does not export uploaded files: those live in storage (see [Backups](#backups-and-restores)). `loaddata` upserts by primary key, in foreign-key order, in one transaction, and resets the sequences.

## Connecting

| Setting | What it does |
| --- | --- |
| `DATABASE_URL` | The connection string the app uses for queries. Can go through a pooler. |
| `DATABASE_DIRECT_URL` | A direct connection to the same database, for the two things that need a session of their own (below). Empty: `DATABASE_URL`. |
| `NUXT_KNIT_DATABASE_POOL_MAX` | Connections per server process (default 10). |
| `NUXT_KNIT_DATABASE_IDLE_TIMEOUT` | Seconds before an idle connection is closed (default 10). |
| `NUXT_KNIT_DATABASE_STATEMENT_TIMEOUT` | Milliseconds before a query is cancelled (default 0: no limit). A value like `15000` stops one slow query from holding a connection forever. |
| `NUXT_KNIT_DATABASE_SSL` | `require` (encrypt and verify the certificate), `no-verify` (encrypt, accept any certificate), or empty to follow the URL's `sslmode`. |

The full list, with examples, is in [Configuration](configuration.md#database). `pnpm manage doctor` connects with `DATABASE_URL` and prints the server version, which is the quickest way to test a connection string.

### Managed providers

Most providers give you two connection strings: a pooled one and a direct one. Use the pooled one as `DATABASE_URL` and the direct one as `DATABASE_DIRECT_URL`.

| Provider | Pooled (`DATABASE_URL`) | Direct (`DATABASE_DIRECT_URL`) |
| --- | --- | --- |
| Neon | the host with `-pooler` in its name | the host without it |
| Supabase | the "transaction pooler" string (port 6543) | the "direct connection" string (port 5432) |
| AWS RDS / Aurora | RDS Proxy endpoint, if you use one | the instance or cluster endpoint |
| Fly Postgres, Railway, Render | usually no pooler: one URL for both | same |

Providers that use certificates your system doesn't trust (RDS without its CA bundle, some others) need `NUXT_KNIT_DATABASE_SSL=no-verify`, or the CA added to the system's store and `require`.

### Connection pooling

Each server process opens up to `NUXT_KNIT_DATABASE_POOL_MAX` connections. Add them up: instances × pool size, plus a worker, plus the realtime listener (one per instance), plus `pnpm manage` commands you run. That total must stay below the database's `max_connections` (or the pooler's limit). With many instances, put PgBouncer (or the provider's pooler) in transaction mode in front and lower the pool size.

Behind a transaction pooler, every statement may run on a different server session. That is fine for queries, for publishing realtime messages, and for the task queue (it claims a task in a single statement). Two things need one session for their whole lifetime, and use `DATABASE_DIRECT_URL`:

- **Migrations** hold an advisory lock so that instances starting together apply each migration once. Through a pooler, the lock and the unlock could land on different sessions.
- **The realtime listener** (`NUXT_KNIT_REALTIME_BACKEND=postgres`) keeps a `LISTEN` open to receive messages from other instances.

`pnpm manage check --deploy` warns when `DATABASE_URL` looks pooled (port 6543, `pooler` or `pgbouncer` in the host) and no direct URL is set.

## Migrations in production

Run migrations once per release, before the new version serves traffic:

```bash
pnpm manage migrate
```

Or let the server apply them at startup with `NUXT_KNIT_AUTO_MIGRATE=always` (the Docker image does). On Postgres this is safe with several instances: they wait for each other on the lock, and each migration is applied once. A release step is still better for anything slow: a server that is migrating isn't serving.

`pnpm manage migrate --plan` prints the SQL that would run.

### Changes without downtime

During a rolling deploy, old and new versions of the app run against the same database for a while. A migration must work for both. Split a breaking change into steps, each its own release:

1. **Expand.** Add the new column or table, nullable or with a default. Old code ignores it; new code writes both old and new.
2. **Backfill.** Copy existing data into the new column, in batches (a custom command, or a task).
3. **Switch.** Make the code read the new column only.
4. **Contract.** Drop the old column, and add `NOT NULL` once every row has a value.

Some operations lock a table while they run. On a large table:

- **Add a `NOT NULL` column** with a constant default (Postgres 11+ does this instantly), or add it nullable, backfill, then set `NOT NULL`.
- **Build big indexes concurrently.** Knit applies each migration in a transaction, and `CREATE INDEX CONCURRENTLY` can't run in one, so a plain `CREATE INDEX` locks writes to the table while it builds. For a large table, build the index by hand first (`psql "$DATABASE_DIRECT_URL" -c 'CREATE INDEX CONCURRENTLY IF NOT EXISTS …'`), then edit the generated migration's statement to `CREATE INDEX IF NOT EXISTS …`, so it does nothing where the index already exists and still creates it on fresh databases.
- **Renames** break old code immediately. Use expand and contract instead.

## Backups and restores

What to back up:

| Data | Where it is | How |
| --- | --- | --- |
| The database | Postgres | Your provider's backups, or `pg_dump` |
| Uploaded files | `NUXT_KNIT_STORAGE_DIR` (default `.data/uploads`), or your S3 bucket | Copy the folder, or bucket versioning and replication |
| The embedded database | `NUXT_KNIT_DATA_DIR` (default `.data/pglite`) | Copy the folder while the server is stopped |

A dump and a restore with the standard tools:

```bash
pg_dump --format=custom --no-owner "$DATABASE_DIRECT_URL" > knit-$(date +%F).dump
pg_restore --clean --if-exists --no-owner --dbname "$DATABASE_DIRECT_URL" knit-2026-12-01.dump
```

Use the direct URL: `pg_dump` needs a session of its own. The dump includes Knit's migration journal (the `drizzle` schema), so a restored database knows which migrations it has.

Test a restore before you need one: restore into a scratch database, point a local copy of the app at it with `DATABASE_URL`, and run `pnpm manage check` and `pnpm manage migrate --plan`.

`dumpdata` and `loaddata` are for moving data between databases and for fixtures, not for backups: they carry rows only, for the tables in your schema.

## Running several instances

With Postgres, any number of app instances can share one database. These settings decide what is shared:

| | One instance | Several instances |
| --- | --- | --- |
| Realtime | `memory` | `NUXT_KNIT_REALTIME_BACKEND=postgres` |
| Cache | `memory` or `fs` | `NUXT_KNIT_CACHE_DRIVER=redis` |
| Uploads | `fs` | `NUXT_KNIT_STORAGE_DRIVER=s3` |
| Tasks | either backend | `NUXT_KNIT_TASKS_BACKEND=database` |

Scheduled tasks run once per schedule however many instances run them (each run is claimed in `knit_task_schedule`). When an instance starts, it puts back in the queue only tasks whose worker is gone: those claimed by a process on the same host that has exited, and those running longer than `NUXT_KNIT_TASKS_STALE_AFTER` seconds (default 3600; set it above your longest task). A task another instance is running is left alone.

`pnpm manage check --deploy` lists the per-instance settings that are still on.

## See also

- [Deployment](deployment/index.md)
- [Configuration](configuration.md#database)
- [Models & data](models.md#databases)
- [Background tasks](tasks.md)
- [Realtime](realtime.md)
