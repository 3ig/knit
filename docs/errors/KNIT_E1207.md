# KNIT_E1207: drizzle-kit failed

`pnpm manage makemigrations` or `pnpm manage inspectdb` ran drizzle-kit, and drizzle-kit exited with an error.

## What you see

```text
drizzle-kit generate exited with code 1
```

Or, from `inspectdb`:

```text
drizzle-kit pull exited with code 1
```

drizzle-kit's own error is printed above this line. With `makemigrations --json` its output is hidden, and the message says to run the command without `--json` to see it.

## Why

Knit doesn't generate SQL itself. It writes a config for drizzle-kit (`apps/web/.knit/drizzle.config.ts`) listing every layer's `server/database/schema.ts`, then runs `drizzle-kit generate` (for `makemigrations`) or `drizzle-kit pull` (for `inspectdb`). This error only says drizzle-kit failed; the reason is in its output.

Common reasons:

- A schema file doesn't load: a syntax error, a missing import, or an import that only works inside Nuxt (auto-imports such as `useDB()`, or `#…` and `~` aliases). drizzle-kit loads `schema.ts` as a plain TypeScript file.
- A migration file or snapshot in `meta/` was edited by hand and no longer parses.
- For `inspectdb`: the database can't be reached (wrong `DATABASE_URL`, Postgres not running).

## How to fix it

1. Run the command again in a terminal, without `--json`, `--check` or `--dry-run` (they hide drizzle-kit's output), and read its error:

```bash
pnpm manage makemigrations
```

2. Fix the file it names. In `schema.ts`, import everything explicitly:

```ts [layers/shop/server/database/schema.ts]
import { pgTable, serial, varchar } from 'drizzle-orm/pg-core'
import { user } from '@knit-framework/core/schema'
```

3. Check that the schema compiles:

```bash
pnpm typecheck
```

If a migration file was edited by hand, restore it from version control. Migrations are generated files.

## See also

- [`manage` CLI: Migrations](../cli.md#migrations)
- [All error codes](index.md)
