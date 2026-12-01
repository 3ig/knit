# KNIT_E2009: The dev server didn't answer

A migration command tried to go through the running `pnpm dev` server, and the server didn't answer or answered with an error.

## What you see

```text
The dev server at http://localhost:3000 did not answer (fetch failed).
```

or

```text
The dev server answered 500: …
```

## Why

The embedded PGlite database can only be opened by one process. While `pnpm dev` holds it, `pnpm manage migrate`, `showmigrations`, `removemigration`, `describe` and `check` ask the dev server to do the work instead. They find it through a small bridge file next to the database, `<dataDir>.dev.json` (by default `apps/web/.data/pglite.dev.json`), which holds the server's URL, a token and its process id. The CLI only uses the bridge when the database is locked and that process is still alive. This error means the server process exists but its HTTP endpoint failed: it is still starting, it is restarting, it crashed during a request, or it is stuck.

## How to fix it

Look at the terminal running `pnpm dev`. If it shows an error, fix it. When the server is up, run the command again:

```bash
pnpm manage migrate
```

If the server is stuck, stop it with Ctrl+C and run the command without it. The CLI then opens the database directly:

```bash
pnpm manage migrate
pnpm dev
```

If you use Postgres (`DATABASE_URL`), the bridge is never needed, because several processes can share the database.

## See also

- [`manage` CLI: migrations](../cli.md#migrations)
- [Development environment](../development.md)
- [All error codes](index.md)
