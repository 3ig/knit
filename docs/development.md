# Development environment

Three ways to run Knit while you develop. Pick one; you can switch at any time.

| | Database | Email | Needs | Best for |
| --- | --- | --- | --- | --- |
| **A. Native, zero-config** | PGlite (embedded, in `apps/web/.data`) | Printed in the terminal | Node 22+, pnpm 10+ | Getting started, most day-to-day work |
| **B. Native + Docker services** | Postgres 17 in Docker | Mailpit inbox in Docker | Node, pnpm, Docker | Production parity, several processes, real email testing |
| **C. Everything in Docker** | Postgres 17 in Docker | Mailpit inbox in Docker | Docker only | No Node on the host, a reproducible team setup |

## A. Native Node, zero-config

```bash
pnpm install
pnpm dev                 # → http://localhost:3000/admin
```

That's all: migrations are applied on start and `/admin` walks you through creating the first admin. Emails (password resets, verification) are printed in the `pnpm dev` terminal.

- **Data:** `apps/web/.data/pglite`. Reset with `rm -rf apps/web/.data`, then `pnpm dev`.
- **One process at a time:** PGlite is embedded and `pnpm dev` holds it. `migrate`, `showmigrations`, `removemigration` and `check` still work: they go through the running dev server (it writes `.data/pglite.dev.json` with its URL and a token). Other commands that touch the database need `pnpm dev` stopped (Knit tells you if you forget). Option B lifts this limit.

## B. Native Node + Postgres and Mailpit in Docker

The repository's [`docker-compose.yml`](../docker-compose.yml) runs **Postgres 17** and **[Mailpit](https://mailpit.axllent.org)** (catches every email in a web inbox).

```bash
pnpm services            # = docker compose up -d
cp apps/web/.env.example apps/web/.env
```

Point the app at the services in `apps/web/.env`:

```bash
DATABASE_URL=postgres://knit:knit@localhost:5432/knit
NUXT_MAIL_URL=smtp://localhost:1025
```

Then develop as usual:

```bash
pnpm dev                 # migrations are applied on start
pnpm manage shell        # works while pnpm dev runs: Postgres handles many processes
```

- **Emails:** open the Mailpit inbox at http://localhost:8025.
- **psql:** `docker compose exec postgres psql -U knit` (or `pnpm manage dbshell`).
- **Stop:** `pnpm services:down`. Data persists in the `postgres-data` volume; `docker compose down -v` deletes it.

### Ports already taken?

Another project's Postgres on 5432 is common. Every host port is configurable; put the overrides in a `.env` file at the **repository root** (Docker Compose reads it), and use the same ports in `apps/web/.env`:

```bash
# .env (repository root): read by docker compose
KNIT_POSTGRES_PORT=55432
KNIT_SMTP_PORT=51025
KNIT_MAIL_UI_PORT=58025
KNIT_APP_PORT=53000

# apps/web/.env: read by the app
DATABASE_URL=postgres://knit:knit@localhost:55432/knit
NUXT_MAIL_URL=smtp://localhost:51025
```

## C. Everything in Docker

```bash
docker compose --profile app up
```

The first start builds a small Node 24 image ([`docker/dev.Dockerfile`](../docker/dev.Dockerfile); everything Docker-related lives in [`docker/`](../docker), and production images are covered in [Deployment](deployment/docker.md)) and runs `pnpm install` inside it, which takes a few minutes. Then the app runs at http://localhost:3000, connected to the Postgres and Mailpit containers, with hot reload from your bind-mounted source.

Run management commands inside the container:

```bash
docker compose exec app pnpm manage createsuperuser
docker compose exec app pnpm manage makemigrations --name add_products
docker compose exec app pnpm manage test --unit --maxWorkers=2   # cap workers next to the dev server
```

- **Dependencies live in the container.** `node_modules` and `.nuxt` folders are container-only volumes, so the container's Linux binaries never replace your host's. After `pnpm manage startapp <name>`, add `/app/layers/<name>/node_modules` and `/app/layers/<name>/.nuxt` to the `app` service's `volumes` in `docker-compose.yml`, then `docker compose --profile app up --build`.
- **Changed dependencies?** `docker compose --profile app restart app` reinstalls (the start command runs `pnpm install`).
- **File watching** uses polling (`CHOKIDAR_USEPOLLING`) so changes on Docker Desktop and OrbStack bind mounts are always picked up.

## Switching between PGlite and Postgres

The database is chosen by one variable: no `DATABASE_URL` means PGlite, `postgres://…` means Postgres. Migrations are the same SQL for both. To copy data across, run `pnpm manage dumpdata --output data.json` against one and `pnpm manage loaddata data.json` against the other.

## Tests and checks

Tests never touch your development database: `pnpm test` runs against in-memory PGlite and a throwaway build, whichever option you use. See [Testing](testing.md).

Before pushing, run what CI runs: `pnpm lint`, `pnpm typecheck`, `pnpm check` and `pnpm test`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Bind for 0.0.0.0:5432 failed: port is already allocated` | Another container uses the port: set `KNIT_POSTGRES_PORT` (see [Ports already taken?](#ports-already-taken)) |
| `… is in use by process N` | PGlite allows one process: stop `pnpm dev`, or use Postgres (option B). Migration commands don't need this: they talk to the dev server |
| `ECONNREFUSED 127.0.0.1:5432` | Postgres isn't running (`pnpm services`), or `DATABASE_URL` uses a different port |
| Emails don't arrive in Mailpit | `NUXT_MAIL_URL` must point at Mailpit's SMTP port (1025 by default), not the UI port |

More in [Troubleshooting](troubleshooting.md).

## See also

- [Getting started](getting-started.md)
- [Configuration](configuration.md)
- [Deployment](deployment/index.md)
